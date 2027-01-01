# AGENTS.md - Circuit Weather Project Specification

## Overview

Circuit Weather is a weather radar for motorsport circuits. It shows live rain radar, forecasts and weather warnings over the selected circuit for every round of Formula 1 and ten other series (see Core Features), so fans can follow the weather during a race weekend.

---

## Technology Stack

| Layer    | Technology                                                |
| -------- | --------------------------------------------------------- |
| Frontend | Vanilla HTML/CSS/JS                                       |
| Mapping  | Mapbox GL JS (Primary) & Leaflet.js with Carto (Fallback) |
| Backend  | Cloudflare Workers with Static Assets                     |
| APIs     | Jolpica F1, OpenF1, TheSportsDB, LibreWXR, RainViewer, Open-Meteo, GitHub |

---

## Security Requirements

### API Keys & Secrets

- **NO API keys in frontend code** - Keys are Worker secrets (`THESPORTSDB_API_KEY`, `MAPBOX_ACCESS_TOKEN`; see Environment). The only key the browser sees is the public Mapbox token, which `/api/config` serves at runtime; it is never committed. Every other service the browser calls is keyless
- **NO sensitive data in git** - `.gitignore` excludes `.env*`, `.dev.vars*`, `.wrangler/`
- **NO user authentication** - App is read-only, no user accounts

### Access Control

- **Hotlink Protection** - Strict `Sec-Fetch-Site`, `Origin`, and `Referer` checks (`checkRequestSource` in `src/worker-utils.js`, applied to every request in `src/worker.js`) block other sites from using the API.
- **XSSI Protection** - `checkFetchDest` in `src/worker-utils.js` validates `Sec-Fetch-Dest` so API endpoints can't be loaded as scripts or objects.
- **Rate Limiting** - In-memory IP-based limiting (1000 req/min per IP per isolate) protects upstream APIs from abuse.

### Third-Party Services

| Service         | Purpose                                                          | Connection           |
| --------------- | ---------------------------------------------------------------- | -------------------- |
| Jolpica F1 API  | Race schedule data (24-hour cache, 30-day last-known-good copy in the cache and in Workers KV) | Proxied (Cached)     |
| OpenF1          | Fallback race schedule data                                      | Direct (Client-side) |
| TheSportsDB     | Non-F1 series schedules (F2, F3, Formula E, WEC, IMSA, Supercars, IndyCar, NASCAR, MotoGP, WorldSBK) and venue coordinates (season state refreshed hourly to monthly per round, 180-day last-known-good copy in the cache and in Workers KV; 30 requests/minute free tier, throttled in the Worker) | Proxied (Cached)     |
| LibreWXR        | Primary radar metadata (1-minute cache, 30-minute last-known-good copy) and weather warnings (5-minute cache, 1-hour last-known-good copy) | Proxied (Cached)     |
| LibreWXR tiles  | Radar, nowcast, storm overlay and satellite tiles (`api.librewxr.net`, CORS `*`) | Direct (Client-side) |
| RainViewer      | Backup radar metadata (1-minute cache), used when LibreWXR fails | Proxied (Cached)     |
| RainViewer tiles | Backup radar tiles (`tilecache.rainviewer.com`, CORS `*`) | Direct (Client-side) |
| Open-Meteo      | Weather forecasts                                                | Direct (Client-side) |
| Mapbox API      | Primary map basemap tiles and rendering                          | Direct (Client-side) |
| Carto           | Fallback map basemap tiles                                       | Direct (Client-side) |
| GitHub          | Track GeoJSON data (24-hour cache)                               | Proxied (Cached)     |
| Mapbox CDN      | Map library assets (1-year cache)                                | Proxied (Cached)     |
| Unpkg (Leaflet) | Map library assets (1-year cache)                                | Proxied (Cached)     |
| Google Fonts    | Typography                                                       | Direct (Client-side) |
| FlagCDN         | Country flags                                                    | Direct (Client-side) |
| Buy Me a Coffee | Support widget                                                   | Direct (Client-side) |
| Cloudflare Web Analytics | Cookie-free visit counts and Core Web Vitals from real visitors (`beacon.min.js` at the end of `index.html`; CSP allows `static.cloudflareinsights.com/beacon.min.js` and `cloudflareinsights.com`) | Direct (Client-side) |

### Data Handling

- **No first-party cookies** used (third-party widgets may use cookies - see PRIVACY.md)
- **localStorage only** for theme/unit/language/series (last picked; used when the URL names none)/autoAdvance/windOverlay/radar layer (radarColour, radarArrows, radarCells, radarLightning, radarSatellite, weatherAlerts) preferences, f1_schedule_cache and series_schedule_cache
- **sessionStorage** only for `mapContextReloadAt`: when the map last reloaded itself after losing its WebGL context, so it does so at most once a minute
- **No PII collected** - See PRIVACY.md

### Language & Spelling

- **New Zealand English** - All documentation and user-facing text (e.g., UI labels, error messages) must use New Zealand English spelling conventions (e.g., 'colour', 'centre', 'programme', 'visualise').
- **Dates** - Use DD/MM/YYYY or ISO 8601 (YYYY-MM-DD).
- **Localisation Roadmap** - Continue improving translations/localisation over time. Prioritise the most widely used languages first, while maintaining quality and consistency across existing locale files.

---

## Deployment

### Platform

Cloudflare Workers with Static Assets

### Repository Structure

```
circuit-weather/
├── public/           # Static assets (served by Cloudflare)
│   ├── index.html
│   ├── styles.css
│   ├── privacy/      # Localized privacy policies
│   ├── src/          # Frontend ES modules (no build step)
│   │   ├── main.js   # Entry point
│   │   └── ...
│   ├── theme.js      # async in <head>: web font, schedule preload (the theme is set inline in index.html)
│   ├── favicon.svg
│   ├── icon-192.png  # PWA icon (192×192)
│   ├── icon-512.png  # PWA icon (512×512)
│   ├── manifest.json # PWA web app manifest
│   ├── robots.txt    # Search engine directives
│   ├── sitemap.xml   # XML Sitemap for SEO
│   ├── sw.js         # Service worker (app shell caching)
│   ├── _headers      # Custom HTTP headers (CSP, security)
│   └── PRIVACY.md
├── src/
│   ├── worker.js          # Cloudflare Worker router (rate limiting, method/hotlink checks, dispatch)
│   ├── worker-utils.js    # Shared worker utilities
│   ├── radar-providers.js # LibreWXR/RainViewer metadata, tile routing and alert sanitising
│   ├── thesportsdb.js     # TheSportsDB client: throttle, coordinates, schedule normalising
│   └── handlers/          # Route handlers, one module per API domain
│       ├── f1.js          # /api/f1/* (Jolpica proxy + last-known-good copy)
│       ├── schedule.js    # /api/schedule/{series} (TheSportsDB, every non-F1 series)
│       ├── radar.js       # /api/radar, /api/alerts
│       ├── track.js       # /api/track/*
│       ├── assets.js      # /api/assets/*
│       ├── health.js      # /api/health
│       └── config.js      # /api/config
├── docs/
│   └── thesportsdb-data-checklist.md # TheSportsDB fields each non-F1 series needs, and how to add a series
├── .github/workflows/  # CI (tests + coverage), Lighthouse, the scans described below, and the Claude Code agent workflow
├── tests/              # Unit tests (vitest)
├── vitest.config.js    # Test setup and coverage thresholds
├── wrangler.toml       # Cloudflare config
├── package.json        # Node.js dependencies (pnpm only; pnpm-lock.yaml)
├── osv-scanner.toml    # Dependency scan allowlist (user decisions only)
├── lighthouserc.json   # Lighthouse CI config and score thresholds
├── README.md
└── LICENSE
```

### Image Assets

| File           | Format | Size          | Purpose                                      | Source                                           |
| -------------- | ------ | ------------- | -------------------------------------------- | ------------------------------------------------ |
| `favicon.svg`  | SVG    | 24×24 viewBox | Browser tab icon                             | Hand-authored (red rounded rect + white F1 flag) |
| `icon-192.png` | PNG    | 192×192 px    | PWA icon (Android install, Apple touch icon) | Generated from `favicon.svg`                     |
| `icon-512.png` | PNG    | 512×512 px    | PWA splash screen / maskable icon            | Generated from `favicon.svg`                     |

**Regenerating icons**: If `favicon.svg` is updated, regenerate the PNGs at 192×192 and 512×512 using any SVG-to-PNG converter (e.g. `cairosvg`, Inkscape, or Pillow with manual drawing). The icons must visually match the favicon design.

### Build & Deploy

```bash
pnpm run dev # local development (see Local Development)
```

Deployment is automatic: the project is connected to Cloudflare's Git integration, and pushing to `main` deploys it. No manual `wrangler deploy` is needed.

**Previews**: Pushes to any other branch build a [Worker Preview](https://developers.cloudflare.com/workers/previews/) (`npx wrangler preview`) at `<branch>-circuit-weather.<subdomain>.workers.dev`, behind Cloudflare Access. Previews do not inherit production settings: vars go in the `[previews.vars]` block of `wrangler.toml`, and secrets are set separately (Settings → Variables and secrets → Previews Base, or `npx wrangler preview base-config secret put <NAME>`).

### Cloudflare Configuration (wrangler.toml)

```toml
name = "circuit-weather"
main = "src/worker.js"
compatibility_date = "2026-11-19"
preview_urls = true

# Cloudflare Workers with Assets configuration
# https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
[assets]
directory = "./public"
binding = "ASSETS"
# Enable SPA fallback - serve index.html for 404s instead of redirecting
not_found_handling = "single-page-application"
# Only run the worker for API routes - all other routes use SPA fallback
run_worker_first = ["/api/*"]
[[routes]]
pattern = "circuit-weather.racing"
custom_domain = true
[placement]
mode = "smart"

[observability]
enabled = true

[[kv_namespaces]]
binding = "SCHEDULE_KV"   # circuit-weather-schedule
id = "71eb1cc283414eab9da26a5769b2804e"

[previews.vars]
ENVIRONMENT = "preview"

[[previews.kv_namespaces]]
binding = "SCHEDULE_KV"   # circuit-weather-schedule-preview
id = "4ea47e6db6454056b9cd687e1bc5e6a2"
```

### Environment

- Environment variables:
  - `MAPBOX_ACCESS_TOKEN` (optional, secret): Required to use the primary Mapbox GL JS renderer; served to the client by `/api/config`. If omitted, the app falls back to Leaflet.js.
  - `ENVIRONMENT` (optional): Unless it is `production`, the Worker logs upstream and runtime errors to the console. Previews set it to `preview` (`[previews.vars]`).
  - `THESPORTSDB_API_KEY` (optional, secret): TheSportsDB API key for the non-F1 series schedules. Set it with `wrangler secret put THESPORTSDB_API_KEY` (or Settings → Variables and Secrets in the Cloudflare dashboard). If omitted, the public free key (`123`) is used. A premium key raises the rate limit; also raise `UPSTREAM_LIMIT_PER_MINUTE` in `src/thesportsdb.js` to match.
  - `SCHEDULE_KV` (KV binding, in `wrangler.toml`): durable copy of each non-F1 series' season state (see `/api/schedule/{series}`) and of the last good Jolpica F1 schedule (see `/api/f1/*`). Production and previews use separate namespaces.
- **Note:** An `.env.example` file is intentionally omitted. This project is standalone and does not intend to onboard human developers, so it doesn't require others to know how to configure or run it.
- No build step required (vanilla JS)

### Load Performance

Speed matters most on mobile at a circuit, so nothing may block the first render:

- **No render-blocking scripts.** Mapbox GL JS is preloaded (`fetchpriority="low"`) and run by `MapManager` once the token arrives; Leaflet is only fetched if Mapbox can't be used. The Buy Me a Coffee widget is loaded by `src/ui/BuyMeACoffee.js` after the page has loaded (its `document.writeln` is pointed at the container). The Inter stylesheet is added by `theme.js` (`display=swap`).
- **Inline theme, by hash.** The theme is set by the one inline `<script>` in `index.html`, right after the `theme-color` meta, so the first paint waits for no request; `theme.js` (web font, schedule preload) is `async`. The CSP allows that script only by its SHA-256 in `script-src`, in both the `<meta>` CSP and `public/_headers`, and never `'unsafe-inline'`. If you change the script, update both hashes: `tests/inline-theme-script.test.js` fails and prints the new one.
- **Early data.** `index.html` preloads `/api/config` and `/api/radar`; `theme.js` preloads the URL's schedule unless a fresh saved copy exists. The schedule loads in parallel with the map, not after it.
- **No module waterfall.** Every module imported at startup is a `<link rel="modulepreload">` in `index.html`; `tests/module-preload.test.js` fails if the list drifts from the imports. Non-English locales are dynamic imports (`LOCALE_LOADERS` in `src/i18n/index.js`), loaded only when chosen.

---

## Functionality Requirements

### Core Features

1. **Series/Round/Session Selection**
   - Series dropdown: Formula 1 (Jolpica, OpenF1 fallback), Formula 2, Formula 3, Formula E, WEC, IMSA, Supercars, IndyCar, NASCAR Cup, MotoGP and World Superbike (TheSportsDB via `/api/schedule/{series}`)
   - Round dropdown shows all races in current season with dates. Once a season is over, next season's first round is the next round: the Worker moves TheSportsDB series on to next season once its round 1 is listed, and F1 loads Jolpica's next-year calendar (`/api/f1/{year}.json`) once it is published, before `current` turns over in January. While Jolpica has no upcoming season (it can publish weeks after the calendar is out, and serves an empty list until then), F1 uses OpenF1's calendar for it, and tries Jolpica again on each load. A saved schedule whose rounds are all over is fetched again
   - Switching series quickly: only the last series picked may change the rounds, URL or map (`beginScheduleLoad` in `CircuitWeatherApp.js`), and the map flies to each circuit straight away (`MapManager.setView` no longer waits for Mapbox to go idle, which animated radar tiles could put off indefinitely)
   - Session dropdown shows each series' sessions with times (F1: FP1-3, Sprint/Qualifying/Race; others: the session names TheSportsDB lists, e.g. Practice, Sprint Race, Feature Race)
   - **Session timing** (`public/src/utils/sessionTiming.js`, the only place it is decided): schedules give start times only, so a session counts as live from its start for an assumed length, cut short when the next session in the round starts (MotoGP and WEC run sessions 5-20 minutes apart). Lengths: 1 h 30 min for practice/qualifying/Hyperpole/sprints; 4 h for a round's main race (the session `race`, else the one at the round's date and time, e.g. MotoGP `gp`, F2/F3 Feature Race); WEC and IMSA races the length in the round's name plus 1 h ("6 Hours of Fuji" 7 h, "Mobil 1 Twelve Hours of Sebring" 13 h, "Rolex 24 At DAYTONA" 25 h; `raceHoursFromName`), or 12 h when the name gives none (longer than any endurance race without a named length, e.g. Petit Le Mans's 10 h). A round is over when its last session is. This drives the automatic pick on load (the live session, else the next), the LIVE/Next markers and auto-advance
   - **Auto-advance** toggle under the session picker (off by default; saved): moves to the next session, and the next round with the map, as each finishes, so the page can be left open as a console (`public/src/ui/AutoAdvance.js`, checked every 30 s and when the tab is seen again). A round or session picked by hand, or opened from a link, is left until the next scheduled change
   - TheSportsDB must be credited as the data source whenever its data is shown (sidebar credit line)

2. **Map Display**
   - Centred on selected circuit
   - Recovers from a lost WebGL context (Android drops them for pages left in the background, leaving the map blank with every control still showing): when the browser gives it back, the style and every layer are rebuilt (Mapbox v3.0.1 only rebuilds its renderer); if it doesn't come back within 3 s of the page being visible, the page reloads (`MapManager.watchContextLoss`). Firefox for Android can lose it without an event, or draw nothing, so 3 s after the page is seen again the map checks it still draws (`MapManager.checkRender`: `isContextLost()`, then the centre pixel of the next frame, which both styles paint opaque); a blank map has its style rebuilt once, then the page reloads
   - Dark/light mode basemaps (Mapbox natively, Carto for Leaflet fallback)
   - Dynamic range circles (outline only) that scale based on map zoom/bounds
   - Distance labels on circles

3. **Weather Radar**
   - Live radar tiles from LibreWXR (RainViewer V2-compatible API), with RainViewer as an automatic fallback
   - Animated playback of past 2 hours plus LibreWXR's experimental 1-hour nowcast (forecast frames are marked on the slider)
   - Timeline slider (adaptive range), starting on the latest observed frame
   - Playback label relative to now ("20 min ago", "Live", "Forecast +20 min"), plus the selected session when it is within 6 hours ("35 min before Race", "1 h 10 min into Race")
   - Provider zoom limits come from `/api/radar` (`maxZoom`: 12 for LibreWXR, 7 for RainViewer). The client caps animation tiles at `CONFIG.RADAR_MAX_TILE_ZOOM` (8): radar data is ~1 km resolution, and each extra zoom level multiplies tile requests across every animation frame (zoom 9 meant ~150 tiles and ~170 MB of decoded images per view)
   - Optional LibreWXR extras: colour schemes, storm motion arrows, storm cells, lightning (Americas only) and satellite clouds
   - Rain at the track: `public/src/map/TrackRain.js` reads the latest observed frame and the nowcast within 3 km of the circuit (black-and-white scheme 0 tiles, where red = dBZ + 32; 20 dBZ counts as rain). While the session is on or starts within the hour, "Rain expected at the track in about 20 min" / "Raining at the track" takes the rain banner (see Weather Forecast). LibreWXR only; nothing is shown for a dry reading or on the RainViewer fallback
   - Attribution: LibreWXR data is CC BY 4.0 and must be credited on the map (plus "Radar-DPC" for Italian data)

4. **Session Countdown**
   - Countdown timer to selected session start
   - Format: days/hours or HH:MM:SS
   - Hidden if target time has passed or session is live

5. **URL Routing**
   - Format: `/{series}/{round}/{session}` (e.g. `/f1/3/race`, `/f2/13/feature-race`)
   - Shareable links
   - Browser back/forward support

6. **Theme Toggle**
   - Dark/light mode
   - Persists in localStorage
   - Updates both UI and map tiles

7. **Unit Toggle**
   - Imperial (miles) / Metric (km)
   - Persists in localStorage
   - Updates range circles

8. **Language Toggle**
   - English (NZ, UK, US), German, Spanish, French, Hungarian, Italian, Korean, Dutch, Brazilian Portuguese, Simplified Chinese and Japanese (`LANGUAGE_NAMES` in `public/src/i18n/index.js`, strings in `public/src/i18n/locales/`); each has a translated privacy policy in `public/privacy/`
   - Persists in localStorage
   - Updates UI text dynamically

9. **Weather Forecast**
   - Session-specific weather forecast (temperature, rain probability, wind)
   - Current conditions widget on the map (`public/src/map/MapWeatherWidget.js`): temperature, rain chance, humidity and wind at the circuit
   - Fetched directly from Open-Meteo API
   - Hourly forecast timeline covering the session's hours still to come: from the hour it starts in (once it is under way, the hour in progress) to its end under the session timing above (1 h 30 min, 4 h for a main race, a WEC/IMSA race's named length plus 1 h or else 12 h, cut short by the next session). Rows drop off as their hour passes, on each 15-minute refresh; a finished session says so. Each row is the hour starting at its time: Open-Meteo stamps `precipitation_probability` with the end of the hour it covers, so `WeatherClient.filterHourly` takes the next stamp's value
   - Rain banner over the map (top centre; under the race card on mobile), the only place rain is summed up, with one message at a time (a Worker outage, see Known Limitations, takes it over, and so does "This circuit's location hasn't loaded yet" for a round with no venue coordinates or track outline, e.g. a partial TheSportsDB schedule; it clears once a refresh brings the venue): rain at the track from the radar while the session is on or within the hour, otherwise a one-line verdict for the session ("Rain likely during Race: 60% between 15:00 and 16:00") from the peak rain probability over the same hours as the timeline: the forecast gives whole hours, so it names the wettest hour (one under way from now, rounded down to 5 minutes, never a time past). Only shown when rain is possible (20%+), only from 3 days before the session until it ends (`RAIN_BANNER_LEAD_HOURS` in `public/src/utils/rain.js`), and recomputed on every forecast refresh

10. **Wind Overlay**
    - Animated wind flow particles over the map
    - Can be toggled on or off via UI
    - Persists in localStorage

11. **Weather Warnings**
    - Official WMO CAP alerts from LibreWXR for a box around the selected circuit
    - Drawn as severity-coloured polygons on the map and listed in the sidebar
    - Alert text is third-party content: render it with `textContent` only
    - Can be toggled on or off via UI (on by default); persists in localStorage

### API Endpoints

| Endpoint        | Purpose                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `/api/f1/*`     | Proxies Jolpica's season schedules only (`current` or a season from 1950 to next year, with or without `.json`; any other path is a 404, so unique paths can't bypass the cache and get the Worker's shared addresses rate-limited) with 24-hour edge caching; serves a 30-day last-known-good copy if Jolpica fails. Season schedules (`current.json`, and seasons within a year of now) also keep that copy in Workers KV (`SCHEDULE_KV`, key `f1/{path}`, rewritten only when the schedule changes or the copy is a week old): Jolpica often answers the Worker's shared addresses with 429, and a data centre with no cached copy of its own would otherwise send visitors to the OpenF1 fallback, which has no venue coordinates |
| `/api/schedule/{series}` | Non-F1 season (`f2`, `f3`, `fe`, `wec`, `imsa`, `supercars`, `indycar`, `nascar`, `motogp`, `wsbk`; see `SERIES` in `src/thesportsdb.js`) built round by round from TheSportsDB, with at most 10 upstream calls per request, a 20/minute per-isolate throttle and a 60-second pause after a 429. Returns Ergast-shaped races with a `sessions` array and `complete: false` (cached 1 minute) while still filling; complete schedules are cached 15 minutes. Two days after a season's last event it moves on to next season as soon as TheSportsDB lists that season's round 1; it also moves on before the whole finished season is fetched when the league's next event is next season's and every round fetched so far is two days past (a rate-limited season can take a long time to fetch in full). The season state is also kept in Workers KV (`SCHEDULE_KV`, written at most every 30 minutes per series, and straight away when the season changes), and each request uses the newer of the KV and cache copies: TheSportsDB often answers the Worker's shared Cloudflare addresses with 429 even at low traffic, and a data centre's cache can be evicted, so without KV a schedule could go blank |
| `/api/radar`    | LibreWXR radar metadata (RainViewer fallback), normalised with `provider` and `maxZoom`, 1-minute caching; serves a 30-minute last-known-good copy if both fail. Radar and satellite tiles are not proxied: the client loads them straight from the providers (`tileBase` in `public/src/map/RadarFrames.js`), because every `/api/*` request is a billed Worker request, even from cache, and proxied tiles (hundreds per visit) used up the Workers free plan's 100,000 requests/day. Do not route tiles back through the Worker |
| `/api/alerts`   | Proxies LibreWXR weather alerts for `?lat=&lon=` (±2° box) with 5-minute caching and a 1-hour last-known-good copy (expired alerts dropped); output is sanitised GeoJSON |
| `/api/track/*`  | Proxies to GitHub for GeoJSON track data with 24-hour caching                                                |
| `/api/assets/*` | Proxies to Unpkg (Leaflet) and Mapbox CDNs for map library assets with 1-year immutable caching (strict CSP) |
| `/api/health`   | System status check (upstream connectivity and app version) with 60-second caching                           |
| `/api/config`   | Serves client configuration (the Mapbox token from `MAPBOX_ACCESS_TOKEN`) with 24-hour caching               |

---

## Prohibited Changes

> **Do NOT add a "Skip to content" link.** This is a single-page application with one view, so there is no repeated navigation block to skip past.

---

## Known Limitations

1. **Radar Zoom Limits** - LibreWXR serves tiles up to zoom 12; the RainViewer fallback free tier is limited to zoom 7 (Jan 2026). We use **512px tiles** with `zoomOffset: -1` (Leaflet `maxNativeZoom` = limit + 1) to reduce requests.
2. **LibreWXR Public Instance** - Best-effort with no published uptime or rate limits, which is why RainViewer stays as a fallback. The nowcast is experimental, lightning only covers the Americas, and radar coverage outside the US, Canada, Europe, Japan and parts of Asia comes from satellite estimates and model data.
3. **Radar Opacity** - Tiles must be added with small opacity (0.01) initially to trigger loading.
4. **F1 API Rate Limits** - Edge caching via Worker mitigates this.
5. **TheSportsDB Free Tier** - 30 requests/minute and only 15 events from the season endpoint, so `/api/schedule/{series}` builds a season over a few requests (nearest the next round first) and the client re-fetches partial schedules. Its data has gaps: F3 rounds and some late-season F2 rounds list only races, some Formula E rounds have no venue (no coordinates), and only venues F1 also races on get a track outline (F2/F3/WEC/IMSA/Supercars only; Formula E, IndyCar, NASCAR and the bike series run different layouts). WEC lists qualifying and Hyperpole per class (e.g. "Hyperpole - Hypercar"), and some session starts are listed as 00:00 UTC placeholders. Some leagues lag on `strCurrentSeason` (IMSA), so the season is the later of it and the latest finished event's season; MotoGP and IndyCar put a placeholder venue (ID 1, no coordinates) on most events, so venues with coordinates win. See `docs/thesportsdb-data-checklist.md` for every field to check when auditing or fixing a league's data.
6. **Workers Free Plan Limit** - 100,000 Worker requests a day per account (every `/api/*` request, cache hits included), reset at midnight UTC. Past it, Cloudflare answers `/api/*` with its HTML error 1027 page while the static site still loads. `public/src/utils/apiStatus.js` spots that (the Worker's own errors are always JSON) and the app says so in the banner over the map and in the sidebar, with the reset in local time, instead of blaming Jolpica or a schedule source. Every `/api/*` fetch should pass its response to `noteApiResponse`.
7. **Current Weather Rate Limits** - The live current weather widget triggers an Open-Meteo API call per circuit change, which may hit 429 rate limits during high traffic.

---

## Test & Verification File Policy

> **Important**: Do NOT persist one-off test scripts, verification files, or debug artifacts in the project.

### Rules

1. **No ad-hoc test files** - Scripts like `verify_*.py`, `test_*.js`, or similar should not be committed
2. **No screenshots or artifacts** - Files like `verification.png`, `debug_output.txt`, etc. must be deleted after use
3. **Clean up after yourself** - If you create temporary files for testing, remove them before completing your task
4. **Use proper test locations** - Persistent unit tests should be placed in the `tests/` directory and must pass `pnpm test`.

### If You Find Orphaned Test Files

If you discover files that appear to be one-off agent tests (e.g., standalone verification scripts not referenced anywhere), flag them to the user for removal.

---

## Local Development

> **Note:** These instructions are for **AI Agents** working on the project. This project does not intend to onboard human developers; human developers do not need instructions on how to run the project locally. If you just want to use the site, please visit the live version at **https://circuit-weather.racing**.

The app needs the Worker for its `/api/*` routes, so a static file server is not enough. Run it with the `wrangler` CLI.

1.  **Clone the repository.**
2.  **Install Node.js.**
    v24+ ([nodejs.org](https://nodejs.org/)), to match CI.
3.  **Install dependencies** at the project root:
    ```bash
    pnpm install
    ```
4.  **Start the local development server.**

    ```bash
    # Uses the wrangler version pinned in package.json
    pnpm run dev

    # Or, with wrangler installed globally
    wrangler dev

    # Or, without pnpm
    npx wrangler dev
    ```

5.  **Open the local address in your browser.**
    Wrangler serves the site at `http://localhost:8787`, running both the static assets and the Worker. KV (`SCHEDULE_KV`) is simulated locally.

Secrets are optional locally. Without `MAPBOX_ACCESS_TOKEN` the map uses Leaflet, and without `THESPORTSDB_API_KEY` the free key is used. To set them for `wrangler dev`, put them in `.dev.vars` or `.env` at the project root (both gitignored).

### Running Tests

Unit tests for the Worker and the frontend use `vitest`.

```bash
# Run the test suite once
pnpm test

# Run the test suite in watch mode (recommended for development)
pnpm run test:watch
```

#### Test Coverage

CI (`.github/workflows/ci.yml`) runs `pnpm install --frozen-lockfile` and `pnpm run test:coverage` on Node 24, and fails if coverage drops below the thresholds in `vitest.config.js`. To check locally before pushing:

```bash
pnpm run test:coverage
```

#### Lighthouse

`.github/workflows/lighthouse.yml` runs Lighthouse on every pull request to `main`. Lighthouse CI starts `wrangler dev` itself (config in `lighthouserc.json`) and audits `/` (mobile, three runs, median). No secrets are passed, so the Mapbox map does not load and the scores cover the rest of the page. Scores and Core Web Vitals go to the job summary and the HTML reports to the `lighthouse-reports` artifact. Accessibility and SEO below their thresholds fail the check; performance and best practices only warn, because runner timings are noisy. To reproduce it, stop any `wrangler dev` on port 8787, then run `npx @lhci/cli@0.18.0 collect` and `npx @lhci/cli@0.18.0 assert`. A failing accessibility or SEO score is this pull request's to fix; do not lower a threshold unless the user decides to.

### Stopping the Dev Server

Stop `wrangler dev` when you are finished, and check the port is free before starting another one.

```bash
lsof -i :8787   # find the PID listening on the port
kill <PID>      # use kill -9 only if it doesn't exit
```

On Windows, use `netstat -ano | findstr ":8787"` and `taskkill /PID <pid> /F`.

## Compatibility

**Apple Silicon:** Development on Apple Silicon (M1/M2/M3) Macs is fully supported.

**Raspberry Pi / Linux ARM:** Please note that the `wrangler` CLI may encounter an `Unsupported platform` error during installation on Linux ARM-based systems (like the Raspberry Pi). Development is recommended on an x86/x64-based machine or Apple Silicon Mac.

## Dependency vulnerability scanning

Every pull request runs `.github/workflows/osv-scanner.yml`, which scans **every** dependency in the repository with [OSV-Scanner](https://google.github.io/osv-scanner/), not just the ones the pull request changes. It fails on any known vulnerability of **any severity** that is not listed in `osv-scanner.toml`.

A pull request that never touched a dependency can still fail this check: it means a new advisory was published against something already in use. Treat it as this pull request's to deal with. It is not a flake, and re-running will not clear it.

### When the scan fails

1. **Investigate every finding.** Record the package, the installed version, the advisory ID and severity, the first fixed version, whether it is a direct or a transitive dependency, and whether it ships at runtime or is dev/build tooling only.
2. **Fix it where you can without changing functionality.** Upgrade within the existing semver range, bump the direct dependency that pulls it in, or force a patched transitive version with `overrides` (npm) / `pnpm.overrides` (pnpm). Then run this repo's full checks (`pnpm install --frozen-lockfile`, then `pnpm run test:coverage`) and confirm behaviour is unchanged. Put the fix in its own commit and say in the pull request what was fixed and how.
3. **Otherwise, stop and flag it to the user for a decision.** That covers: no fixed version exists; the fix needs a major/breaking upgrade; or the fix needs changes beyond the dependency bump. Leave the check red. Report the advisory ID and severity, what is affected and whether the vulnerable code is reachable in this project, and the options (wait for a fix, take the breaking upgrade, replace the package, or accept the risk for now).

### The allowlist (`osv-scanner.toml`) is the user's decision, never yours

- **Never add, extend or renew an `[[IgnoredVulns]]` entry unattended.** Do it only when the user has explicitly decided to accept that specific advisory, and say so in the pull request.
- Every entry needs `id`, a `reason` (why the risk is accepted, who decided it and when) and an `ignoreUntil` date no more than six months ahead.
- When an entry expires and the scan fails again, investigate again from step 1. Do not just move the date.
- Remove an entry as soon as the vulnerability is fixed.
- Do not weaken the scan to get a green check: no `continue-on-error`, no excluded paths or lockfiles, no `--no-resolve`, no dropping `--all-vulns`, no changing when it runs.

Dependabot security-update pull requests (`.github/dependabot.yml`) are reviewed and verified like any other dependency change.

## Code, workflow and secret scanning

Three more checks run on every pull request. Like the dependency scan, each one looks at the **whole repository**, not just what the pull request changes, and any finding fails the check. Treat a failure as this pull request's to deal with, including on code it never touched.

| Workflow | Tool | What it checks |
|---|---|---|
| `.github/workflows/codeql.yml` | GitHub CodeQL (`security-extended`) | This repository's own code: injection, path traversal, SSRF, unsafe redirects, XSS and similar, plus the workflow files themselves (`actions`) |
| `.github/workflows/zizmor.yml` | zizmor | GitHub Actions workflows, composite actions and `dependabot.yml`: unpinned actions, over-broad permissions, credentials left in checkouts, template injection, dangerous triggers, known-vulnerable or impostor actions |
| `.github/workflows/gitleaks.yml` | gitleaks | The **entire git history** for committed credentials (API keys, tokens, private keys) |

### When one of them fails

Follow the same three steps as for the dependency scan: **investigate** every finding; **fix it** where you can without changing functionality and run this repo's checks; **otherwise stop and flag it to the user** with what you found and the options, leaving the check red.

- **CodeQL.** Trace the flagged data flow and decide whether it is reachable with attacker-controlled input. A genuine issue gets a real fix, such as validation, encoding or an allowlist. Do not change code only to silence the query.
- **zizmor.**
  - Pin every third-party action to a full commit SHA with the version in a trailing comment (`uses: owner/action@<40-char sha> # vX.Y.Z`). Resolve the SHA from the tag; never guess one.
  - Give every workflow or job an explicit least-privilege `permissions:` block.
  - Set `persist-credentials: false` on every `actions/checkout` whose job does not push with the checkout's token.
  - Pass `${{ }}` values to `run:` scripts through `env:` rather than inlining them.
  - Triggers that strangers can fire (`issue_comment`, `pull_request_target`, `workflow_run`) are a design decision for the user.
- **gitleaks.**
  - A real secret in history is **already leaked**: this repository is public. Tell the user immediately so the credential can be rotated or revoked. Rewriting history does not undo the exposure, and is never done without the user.
  - Never print, echo or paste a found secret anywhere, including pull requests, comments, commit messages and logs. The scan runs with `--redact` for this reason.

### Suppressions are the user's decision, never yours

Each tool has a way to mute a finding:
- CodeQL: query filters, `paths-ignore` or a dismissed alert;
- zizmor: `# zizmor: ignore[...]` or a `zizmor.yml`;
- gitleaks: `.gitleaksignore` or `# gitleaks:allow`.

**Never add, widen or renew any of them unattended.** Add one only when the user has explicitly accepted that specific finding, record why and who decided next to it, and say so in the pull request. Do not weaken the checks either: no `continue-on-error`, no lowering `min-severity` or the query suite, no excluding paths, no changing when they run.

### Workflow lint (actionlint)

`.github/workflows/actionlint.yml` runs [actionlint](https://github.com/rhysd/actionlint) on every pull request. It checks every workflow for mistakes that make it fail or misbehave: bad syntax, expressions of the wrong type, `needs:` or job outputs that don't exist, wrong action inputs and runner labels, and (through shellcheck) the shell in `run:` steps. zizmor covers security; actionlint covers correctness. Any finding fails the check.

Run it locally before pushing a workflow change: `actionlint` from the repository root. Fix what it reports. Its ignore list (`.github/actionlint.yaml`) is a suppression like the ones above, so it is the owner's decision too.

### OpenSSF Scorecard

`.github/workflows/scorecard.yml` runs [OpenSSF Scorecard](https://scorecard.dev) every Monday, and when branch protection changes. It scores the repository's security practices, such as pinned actions, token permissions, branch protection, code review and signed releases. It doesn't run on pull requests and can't block a merge. Its findings appear as code-scanning alerts in the Security tab, and the score is published to the public Scorecard API.

Fix an alert when the fix is a safe change to this repository, such as pinning an action or narrowing a workflow's permissions, and verify it like any other change. Alerts about repository settings (branch protection, required reviews) and about how the project works (signed releases, fuzzing, a security policy) are the user's decision. Don't dismiss an alert or change repository settings without them.

## Before you start: look at the open pull requests

List the open pull requests and check whether one already touches the file or
symbol you are about to change. If it does, work on something else.

Several agents run against this repository independently and cannot see each
other's work, so they converge on the same target often. One review across these
repositories found three byte-identical pull requests renaming a single import,
three separate attempts at splitting one function, and three sets of tests for
one endpoint. Eleven of the thirty rejected pull requests duplicated another
open one.

## Reporting "no change needed"

Finding that a task needs no code change is a complete result. Report it and
stop. Do not open a pull request, and do not add an unrelated edit so that a
pull request has something to carry.

This was once enforced the other way: a CI gate failed any branch with an empty
diff. Agents responded by manufacturing changes to get the gate green, and some
of that filler was harmful. Across these repositories it suppressed worker error
reporting in production builds, made a failed upload report the wrong reason, and
moved a content-type check to after the response had been buffered into memory.
