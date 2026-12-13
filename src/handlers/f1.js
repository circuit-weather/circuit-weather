/**
 * /api/f1/* — proxies the Jolpica F1 season schedules (current or one season)
 * with 24-hour edge caching and a
 * 30-day last-known-good copy served when Jolpica fails.
 *
 * The last-known-good copy of a season schedule is also kept in Workers KV
 * (SCHEDULE_KV, as the TheSportsDB schedules are): the Cache API is per data
 * centre, so a data centre that had no recent success had nothing to fall back
 * on while Jolpica answered 429, and every visitor it served got the OpenF1
 * fallback (which has no venue coordinates).
 */

import {
  VALID_API_PATH_REGEX,
  DOTFILE_REGEX,
  recursivelyDecodePath,
  checkFetchDest,
  API_SECURITY_HEADERS,
  setCorsHeaders,
  createErrorResponse,
  getParsedMimeType,
  getErrorCacheTTL,
  cacheAndReturnError,
  createCacheHitResponse
} from '../worker-utils.js';

// Per-upstream timeouts to prevent resource exhaustion while allowing for slow upstreams
const TIMEOUT_API_F1 = 5000;

// Jolpica rate-limits by IP, and Workers share Cloudflare's egress IPs with other
// tenants, so 429s can happen regardless of our own traffic. Each successful F1 API
// response is also kept as a long-lived "last known good" copy under a separate
// cache key, and served when Jolpica fails rather than returning an error.
const STALE_API_TTL = 30 * 24 * 60 * 60; // 30 days
// KV copies are refreshed when the schedule changes, or after a week to renew
// their expiry: Jolpica's schedule rarely changes, so this keeps KV writes rare
// (the free plan allows 1,000 a day, shared with the TheSportsDB schedules).
const KV_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const kvKey = (apiPath) => `f1/${apiPath}`;
export const JOLPICA_SCHEDULE_URL = 'https://api.jolpi.ca/ergast/f1/current.json';

/**
 * Only season schedules get a KV copy: this season's, last season's and next
 * season's (the client asks for next season's once this one is over). Any other
 * path could be requested, and must not be able to fill KV or use up its writes.
 */
export function isKvSchedulePath(apiPath, now = Date.now()) {
  if (apiPath === 'current.json') return true;
  const match = /^(\d{4})\.json$/.exec(apiPath);
  if (!match) return false;
  const year = new Date(now).getUTCFullYear();
  return Math.abs(Number(match[1]) - year) <= 1;
}

// Jolpica's data starts with the 1950 season.
const FIRST_F1_SEASON = 1950;

/**
 * The schedules the client asks for: `current` and a single season, with or
 * without `.json`. Seasons run from 1950 to next year, which the client asks
 * for once this season is over.
 */
export function isSeasonSchedulePath(apiPath, now = Date.now()) {
  const match = /^(current|\d{4})(?:\.json)?$/.exec(apiPath);
  if (!match) return false;
  if (match[1] === 'current') return true;
  const season = Number(match[1]);
  return season >= FIRST_F1_SEASON && season <= new Date(now).getUTCFullYear() + 1;
}

/**
 * Reads the KV copy of a schedule, or null if there is none (or KV is unavailable).
 * @returns {Promise<{body: string, savedAt: number}|null>}
 */
async function readKvCopy(env, apiPath) {
  if (!env?.SCHEDULE_KV || !isKvSchedulePath(apiPath)) return null;
  try {
    const { value, metadata } = await env.SCHEDULE_KV.getWithMetadata(kvKey(apiPath), 'text');
    if (typeof value !== 'string' || value === '') return null;
    return { body: value, savedAt: Number(metadata?.savedAt) || 0 };
  } catch {
    return null;
  }
}

/**
 * Saves a successful schedule to KV, unless KV already holds the same body
 * saved within the last week.
 * @param {ReadableStream} stream - the upstream body (always read, so the tee drains)
 */
async function saveKvCopy(env, apiPath, stream) {
  try {
    const body = await new Response(stream).text();
    if (!env?.SCHEDULE_KV || !isKvSchedulePath(apiPath)) return;
    const existing = await readKvCopy(env, apiPath);
    const now = Date.now();
    if (existing && existing.body === body && now - existing.savedAt < KV_REFRESH_MS) return;
    await env.SCHEDULE_KV.put(kvKey(apiPath), body, {
      expirationTtl: STALE_API_TTL,
      metadata: { savedAt: now },
    });
  } catch {
    // KV unavailable: the data centre's cached copy still covers this one
  }
}

/**
 * Validates the API path for security and format.
 * Returns an error Response if invalid, or a valid decoded path string.
 */
function validateApiPath(request, rawPath) {
  // SEC: Recursively decode path to prevent multiple-encoding bypasses
  let apiPath = recursivelyDecodePath(rawPath);
  if (apiPath === null) {
    return createErrorResponse(request, 400, 'Invalid API path encoding');
  }

  // Validate apiPath: Strict whitelist + structure check
  // Allows: alphanumeric, dot, hyphen, underscore, slash
  // Rejects: anything else (%, space, <, >, etc.), directory traversal (..), empty segments (//), absolute paths (/)

  // SEC: Input length limit to prevent DoS/resource exhaustion
  if (apiPath.length > 255) {
    return createErrorResponse(request, 400, 'Path too long');
  }

  // SEC: Prevent access to hidden files/directories (dotfiles)
  // Bolt Optimization: Use regex instead of split/some for performance
  const hasDotfiles = DOTFILE_REGEX.test(apiPath);

  if (!VALID_API_PATH_REGEX.test(apiPath) || apiPath.includes('..') || apiPath.includes('//') || apiPath.startsWith('/') || hasDotfiles) {
    return createErrorResponse(request, 400, 'Invalid API path');
  }

  return apiPath;
}

/**
 * Checks cache for F1 API response and returns hit Response if found.
 */
async function checkApiCache(request, cache, cacheKey) {
  const response = await cache.match(cacheKey);
  if (!response) return null;
  return createCacheHitResponse(response, request);
}

/**
 * Fetches F1 API data from upstream, validates response, caches it, and returns it to client.
 */
async function fetchAndCacheApiRequest({ request, env, ctx, apiPath, upstreamUrl, cache, cacheKey }) {
  const stale = { request, env, ctx, apiPath, cache, cacheKey, upstreamUrl };
  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'CircuitWeather/1.0',
      },
      signal: AbortSignal.timeout(TIMEOUT_API_F1),
    });

    const status = upstreamResponse.status;

    if (!upstreamResponse.ok) {
      return serveStaleOrError({ ...stale, status, message: 'Upstream API error' });
    }

    // SEC: Strict Content-Type Validation
    // Prevent cache poisoning if upstream returns HTML error page with 200 OK
    // Bolt Security: Use strict MIME comparison, not substring check
    const { contentType, mime } = getParsedMimeType(upstreamResponse);

    if (mime !== 'application/json') {
      if (env.ENVIRONMENT !== 'production') {
        console.error(`Upstream Invalid Content-Type: ${contentType} (parsed: ${mime})`);
      }
      return serveStaleOrError({ ...stale, status: 502, message: 'Invalid upstream content type' });
    }

    // Bolt Optimization: Stream response instead of buffering text
    const [cacheBody, rest] = upstreamResponse.body.tee();
    const [staleBody, clientBody] = rest.tee();
    // The KV copy needs the body as text, so read it from the stale copy's branch
    const [staleCacheBody, kvBody] = staleBody.tee();

    // Create cacheable response (24 hours)
    // We store '*' in cache as a fallback, but we always override on delivery
    const cacheHeaders = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=86400',
      'X-Cache': 'MISS',
      'X-Upstream-Status': status.toString(),
      'Access-Control-Allow-Origin': '*', // Store permissive, override on delivery
      ...API_SECURITY_HEADERS
    });

    const cacheResponse = new Response(cacheBody, {
      status: 200,
      headers: cacheHeaders,
    });

    // Save to cache
    ctx.waitUntil(cache.put(cacheKey, cacheResponse));

    // Save the long-lived "last known good" copy
    const staleHeaders = new Headers(cacheHeaders);
    staleHeaders.set('Cache-Control', `public, max-age=${STALE_API_TTL}`);
    ctx.waitUntil(cache.put(getStaleApiCacheKey(upstreamUrl), new Response(staleCacheBody, {
      status: 200,
      headers: staleHeaders,
    })));
    // ...and its shared copy in KV, for data centres that have none
    ctx.waitUntil(saveKvCopy(env, apiPath, kvBody));

    // Prepare response for client with strict CORS
    const clientHeaders = new Headers(cacheHeaders);
    setCorsHeaders(clientHeaders, request);

    return new Response(clientBody, {
      status: 200,
      headers: clientHeaders
    });

  } catch (error) {
    if (env.ENVIRONMENT !== 'production') {
      console.error('API Fetch Error:', error); // Log internal details
    }
    const staleResponse = await serveStale({ ...stale, status: 502 });
    if (staleResponse) return staleResponse;
    return createErrorResponse(request, 502, 'Failed to fetch from upstream');
  }
}

/**
 * Cache key for the long-lived "last known good" copy of an F1 API response.
 */
function getStaleApiCacheKey(upstreamUrl) {
  const staleUrl = new URL(upstreamUrl);
  staleUrl.searchParams.set('cw_stale', '1');
  return new Request(staleUrl.toString());
}

/**
 * Serves the last known good F1 API response after an upstream failure: this data
 * centre's cached copy, else the shared copy in KV. The stale copy is also written to the primary cache key for the usual error TTL, so
 * upstream isn't retried on every request while it is failing.
 * @returns {Promise<Response|null>} null if no stale copy is available
 */
async function serveStale({ request, env, ctx, apiPath, cache, cacheKey, upstreamUrl, status }) {
  let stale;
  try {
    stale = await cache.match(getStaleApiCacheKey(upstreamUrl));
  } catch {
    stale = null;
  }

  let body;
  let headers;
  if (stale) {
    body = await stale.text();
    headers = new Headers(stale.headers);
  } else {
    const kvCopy = await readKvCopy(env, apiPath);
    if (!kvCopy) return null;
    body = kvCopy.body;
    headers = new Headers({
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*', // Store permissive, override on delivery
      ...API_SECURITY_HEADERS
    });
    // Keep it in this data centre's cache too, so KV isn't read on every failure
    const staleHeaders = new Headers(headers);
    staleHeaders.set('Cache-Control', `public, max-age=${STALE_API_TTL}`);
    ctx.waitUntil(cache.put(getStaleApiCacheKey(upstreamUrl), new Response(body, {
      status: 200,
      headers: staleHeaders,
    })));
  }

  headers.set('Cache-Control', `public, max-age=${getErrorCacheTTL(status)}`);
  headers.set('X-Cache', 'STALE');
  headers.set('X-Upstream-Status', status.toString());

  ctx.waitUntil(cache.put(cacheKey, new Response(body, { status: 200, headers })));

  const clientHeaders = new Headers(headers);
  setCorsHeaders(clientHeaders, request);
  return new Response(body, { status: 200, headers: clientHeaders });
}

/**
 * Serves the last known good F1 API response if available, otherwise caches and returns the error.
 */
async function serveStaleOrError({ request, env, ctx, apiPath, cache, cacheKey, upstreamUrl, status, message }) {
  const staleResponse = await serveStale({ request, env, ctx, apiPath, cache, cacheKey, upstreamUrl, status });
  if (staleResponse) return staleResponse;
  return cacheAndReturnError({ request, cache, cacheKey, status, message, ctx });
}

/**
 * Handle F1 API requests with caching
 */
export async function handleApiRequest(request, env, ctx, url) {
  // SEC: Ensure request is not from a script tag (XSSI protection)
  if (!checkFetchDest(request)) {
    return createErrorResponse(request, 403, 'Invalid fetch destination');
  }

  // Extract path parameters after /api/f1/
  // e.g. /api/f1/current -> current
  const rawPath = url.pathname.slice('/api/f1/'.length);

  const validatedOrError = validateApiPath(request, rawPath);
  if (validatedOrError instanceof Response) return validatedOrError;
  const apiPath = validatedOrError;

  // SEC: Only season schedules are proxied. Any other path would let a script
  // cycle unique paths past the cache, so every request reaches Jolpica from
  // Cloudflare's shared addresses and pushes it into rate-limiting the site.
  if (!isSeasonSchedulePath(apiPath)) {
    return createErrorResponse(request, 404, 'Unknown F1 API path');
  }

  // Build upstream URL
  const upstreamUrl = `https://api.jolpi.ca/ergast/f1/${apiPath}`;

  // Cache key based on the full upstream URL
  // SEC: Normalize cache key to URL only to prevent cache busting via headers
  const cacheKey = new Request(upstreamUrl);
  const cache = caches.default;

  // Check cache match
  // Intentionally terse one-line early returns (and 'return await' for the final call), matching the style used throughout this file.
  // Expanding to braces / dropping 'await' is purely cosmetic; do not re-propose.
  const cachedResponse = await checkApiCache(request, cache, cacheKey);
  if (cachedResponse) return cachedResponse;

  return await fetchAndCacheApiRequest({ request, env, ctx, apiPath, upstreamUrl, cache, cacheKey });
}
