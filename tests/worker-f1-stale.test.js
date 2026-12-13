import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker from "../src/worker.js";
import { isKvSchedulePath, isSeasonSchedulePath } from "../src/handlers/f1.js";

// --- Mocks ---

// Mock Cache API
const cacheStore = new Map();
const mockCache = {
  match: vi.fn(async (request) => {
    const key = request.url;
    return cacheStore.get(key)?.clone();
  }),
  put: vi.fn(async (request, response) => {
    const key = request.url;
    cacheStore.set(key, response.clone());
  }),
};

vi.stubGlobal("caches", {
  default: mockCache,
});

const SCHEDULE_URL = "https://api.jolpi.ca/ergast/f1/current.json";
const STALE_URL = `${SCHEDULE_URL}?cw_stale=1`;
const SCHEDULE_BODY = JSON.stringify({ MRData: { RaceTable: { Races: [{ round: "1" }] } } });

describe("Worker F1 API stale fallback", () => {
  let mockFetch;
  let env;
  let ctx;
  let pending;

  beforeEach(() => {
    cacheStore.clear();
    vi.clearAllMocks();

    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    env = { ENVIRONMENT: "test" };
    pending = [];
    ctx = { waitUntil: vi.fn((p) => pending.push(p)) };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const createRequest = (path) =>
    new Request(`https://circuit-weather.racing${path}`, {
      headers: { "Sec-Fetch-Site": "same-origin" },
    });

  const jsonResponse = (body, status = 200) =>
    new Response(body, { status, headers: { "Content-Type": "application/json" } });

  const fetchSchedule = async () => {
    const res = await worker.fetch(createRequest("/api/f1/current.json"), env, ctx);
    await Promise.all(pending);
    return res;
  };

  it("stores a long-lived last-known-good copy on success", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));

    const res = await fetchSchedule();

    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SCHEDULE_BODY);
    const stale = cacheStore.get(STALE_URL);
    expect(stale).toBeDefined();
    expect(stale.headers.get("Cache-Control")).toBe("public, max-age=2592000");
    expect(await stale.text()).toBe(SCHEDULE_BODY);
  });

  it("serves the stale copy when Jolpica returns 429", async () => {
    cacheStore.set(STALE_URL, jsonResponse(SCHEDULE_BODY));
    mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));

    const res = await fetchSchedule();

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Cache")).toBe("STALE");
    expect(res.headers.get("X-Upstream-Status")).toBe("429");
    expect(await res.text()).toBe(SCHEDULE_BODY);

    // Written to the primary key for the 429 backoff window so upstream isn't retried per request
    const primary = cacheStore.get(SCHEDULE_URL);
    expect(primary.status).toBe(200);
    expect(primary.headers.get("Cache-Control")).toBe("public, max-age=300");
  });

  it("serves the stale copy when Jolpica returns a non-JSON body", async () => {
    cacheStore.set(STALE_URL, jsonResponse(SCHEDULE_BODY));
    mockFetch.mockResolvedValueOnce(
      new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html" } })
    );

    const res = await fetchSchedule();

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Cache")).toBe("STALE");
    expect(res.headers.get("X-Upstream-Status")).toBe("502");
  });

  it("serves the stale copy when the Jolpica fetch throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    cacheStore.set(STALE_URL, jsonResponse(SCHEDULE_BODY));
    mockFetch.mockRejectedValueOnce(new Error("timeout"));

    const res = await fetchSchedule();

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Cache")).toBe("STALE");
    expect(await res.text()).toBe(SCHEDULE_BODY);
  });

  it("returns the cached error when no stale copy exists", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));

    const res = await fetchSchedule();

    expect(res.status).toBe(429);
    expect(res.headers.get("X-Cache")).toBe("ERROR-CACHED");
  });

  it("returns 502 when the fetch throws and the stale lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch.mockRejectedValueOnce(new Error("timeout"));
    mockCache.match
      .mockResolvedValueOnce(undefined) // primary cache miss
      .mockRejectedValueOnce(new Error("cache unavailable")); // stale lookup

    const res = await fetchSchedule();

    expect(res.status).toBe(502);
  });

  it("handles cache.match error in serveStale when upstream returns error status", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));
    mockCache.match
      .mockResolvedValueOnce(undefined) // primary cache miss
      .mockRejectedValueOnce(new Error("cache match thrown error")); // stale lookup in serveStale

    const res = await fetchSchedule();

    expect(res.status).toBe(429);
    expect(res.headers.get("X-Cache")).toBe("ERROR-CACHED");
  });

  describe("shared KV copy", () => {
    let kvStore;
    const KV_KEY = "f1/current.json";

    beforeEach(() => {
      kvStore = new Map();
      env.SCHEDULE_KV = {
        getWithMetadata: vi.fn(async (key) => {
          const entry = kvStore.get(key);
          return entry ? { value: entry.value, metadata: entry.metadata } : { value: null, metadata: null };
        }),
        put: vi.fn(async (key, value, options) => {
          kvStore.set(key, { value, metadata: options?.metadata, options });
        }),
      };
    });

    it("saves a successful schedule to KV with a 30-day expiry", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));

      await fetchSchedule();

      const entry = kvStore.get(KV_KEY);
      expect(entry.value).toBe(SCHEDULE_BODY);
      expect(entry.options.expirationTtl).toBe(2592000);
      expect(entry.metadata.savedAt).toBeGreaterThan(0);
    });

    it("doesn't rewrite an unchanged schedule saved within the week", async () => {
      kvStore.set(KV_KEY, { value: SCHEDULE_BODY, metadata: { savedAt: Date.now() - 60000 } });
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));

      await fetchSchedule();

      expect(env.SCHEDULE_KV.put).not.toHaveBeenCalled();
    });

    it("rewrites a schedule that changed, or a copy over a week old", async () => {
      kvStore.set(KV_KEY, { value: "{\"old\":1}", metadata: { savedAt: Date.now() } });
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));
      await fetchSchedule();
      expect(kvStore.get(KV_KEY).value).toBe(SCHEDULE_BODY);

      cacheStore.clear();
      pending = [];
      kvStore.set(KV_KEY, { value: SCHEDULE_BODY, metadata: { savedAt: Date.now() - 8 * 86400000 } });
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));
      await fetchSchedule();
      expect(env.SCHEDULE_KV.put).toHaveBeenCalledTimes(2);
    });

    it("serves the KV copy when Jolpica fails and this data centre has none", async () => {
      kvStore.set(KV_KEY, { value: SCHEDULE_BODY, metadata: { savedAt: 1 } });
      mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));

      const res = await fetchSchedule();

      expect(res.status).toBe(200);
      expect(res.headers.get("X-Cache")).toBe("STALE");
      expect(res.headers.get("X-Upstream-Status")).toBe("429");
      expect(res.headers.get("Content-Type")).toBe("application/json");
      expect(await res.text()).toBe(SCHEDULE_BODY);
      // Copied into this data centre's cache, so KV isn't read on every failure
      const local = cacheStore.get(STALE_URL);
      expect(local.headers.get("Cache-Control")).toBe("public, max-age=2592000");
      expect(await local.text()).toBe(SCHEDULE_BODY);
      expect(cacheStore.get(SCHEDULE_URL).headers.get("Cache-Control")).toBe("public, max-age=300");
    });

    it("serves the KV copy when the Jolpica fetch throws", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      kvStore.set(KV_KEY, { value: SCHEDULE_BODY, metadata: { savedAt: 1 } });
      mockFetch.mockRejectedValueOnce(new Error("timeout"));

      const res = await fetchSchedule();

      expect(res.status).toBe(200);
      expect(await res.text()).toBe(SCHEDULE_BODY);
    });

    it("prefers this data centre's cached copy over KV", async () => {
      cacheStore.set(STALE_URL, jsonResponse(SCHEDULE_BODY));
      mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));

      await fetchSchedule();

      expect(env.SCHEDULE_KV.getWithMetadata).not.toHaveBeenCalled();
    });

    it("returns the error when KV fails or is empty", async () => {
      env.SCHEDULE_KV.getWithMetadata.mockRejectedValueOnce(new Error("kv down"));
      mockFetch.mockResolvedValueOnce(jsonResponse("{}", 429));
      expect((await fetchSchedule()).status).toBe(429);

      cacheStore.clear();
      pending = [];
      mockFetch.mockResolvedValueOnce(jsonResponse("{}", 503));
      expect((await fetchSchedule()).status).toBe(503);
    });

    it("still serves a success when the KV write fails", async () => {
      env.SCHEDULE_KV.put.mockRejectedValueOnce(new Error("kv down"));
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));

      const res = await fetchSchedule();

      expect(res.status).toBe(200);
      expect(await res.text()).toBe(SCHEDULE_BODY);
    });

    it("keeps paths other than season schedules out of KV", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(SCHEDULE_BODY));
      const res = await worker.fetch(createRequest("/api/f1/1999.json"), env, ctx);
      await Promise.all(pending);

      expect(res.status).toBe(200);
      expect(env.SCHEDULE_KV.put).not.toHaveBeenCalled();
    });

    it("limits KV to current.json and seasons within a year of now", () => {
      const now = Date.UTC(2026, 10, 29);
      expect(isKvSchedulePath("current.json", now)).toBe(true);
      expect(isKvSchedulePath("2025.json", now)).toBe(true);
      expect(isKvSchedulePath("2026.json", now)).toBe(true);
      expect(isKvSchedulePath("2027.json", now)).toBe(true);
      expect(isKvSchedulePath("2028.json", now)).toBe(false);
      expect(isKvSchedulePath("1999.json", now)).toBe(false);
      expect(isKvSchedulePath("current/drivers.json", now)).toBe(false);
    });
  });

  describe("path allowlist", () => {
    it("proxies only season schedules", () => {
      const now = Date.UTC(2026, 10, 29);
      for (const p of ["current", "current.json", "1950.json", "2026.json", "2027", "2027.json"]) {
        expect(isSeasonSchedulePath(p, now)).toBe(true);
      }
      for (const p of ["1949.json", "2028.json", "current/drivers.json", "2026/1.json", "drivers.json", "current.xml", ""]) {
        expect(isSeasonSchedulePath(p, now)).toBe(false);
      }
    });

    it("rejects other paths without calling Jolpica", async () => {
      const res = await worker.fetch(createRequest("/api/f1/current/drivers.json"), env, ctx);
      expect(res.status).toBe(404);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe("health check", () => {
    const okHead = () => Promise.resolve({ status: 200, ok: true });

    it("reports Jolpica's status from the cached schedule without probing it", async () => {
      cacheStore.set(
        SCHEDULE_URL,
        new Response(SCHEDULE_BODY, { headers: { "X-Upstream-Status": "429" } })
      );
      mockFetch.mockImplementation(okHead);

      const res = await worker.fetch(createRequest("/api/health"), env, ctx);
      const body = await res.json();

      expect(body.upstreams.jolpica).toBe(429);
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(mockFetch.mock.calls.map(([url]) => url)).not.toContain(SCHEDULE_URL);
    });

    it("falls back to the cached response status when no upstream status is recorded", async () => {
      cacheStore.set(SCHEDULE_URL, new Response(SCHEDULE_BODY, { status: 200 }));
      mockFetch.mockImplementation(okHead);

      const res = await worker.fetch(createRequest("/api/health"), env, ctx);
      const body = await res.json();

      expect(body.upstreams.jolpica).toBe(200);
    });

    it("probes Jolpica when no schedule is cached", async () => {
      mockFetch.mockImplementation(okHead);

      const res = await worker.fetch(createRequest("/api/health"), env, ctx);
      const body = await res.json();

      expect(body.upstreams.jolpica).toBe(200);
      expect(mockFetch.mock.calls.map(([url]) => url)).toContain(SCHEDULE_URL);
    });
  });
});
