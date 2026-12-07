# Privacy Policy

**Last updated:** December 2026

## Overview

Circuit Weather is an open-source web application that displays real-time weather radar for Formula 1 race circuits. We are committed to transparency regarding how our application operates and how your data is handled.

## Data Collection

**Circuit Weather itself does not collect, store, or process any personal data.**

- No user accounts or registration.
- No cookies, advertising trackers or tracking across websites. Anonymous, cookie-free visit and page-speed statistics only (see Cloudflare below).
- No database of user information.

However, the application relies on third-party services and infrastructure which may process standard web request data (such as your IP address and User Agent) to function.

## Infrastructure & Caching

### Cloudflare

This website is hosted on **Cloudflare Workers** (using Static Assets) which serves both the website and powers its API. We leverage Cloudflare's global edge network to aggressively cache data close to you.

- **Privacy Proxy:** To enhance your privacy, requests for F1 schedules, Track Layouts, Leaflet library assets, Mapbox GL JS assets, and **radar metadata and weather warnings** (LibreWXR, with RainViewer as a backup) are proxied through our Cloudflare Worker. This hides your IP address from these third-party services. Radar and satellite map tiles are the exception: your browser loads them directly from LibreWXR or RainViewer (see below).
- **Advanced Caching:** We utilize advanced edge caching features to store API responses on Cloudflare's servers. This minimizes data usage and reduces load on the open-source community APIs we rely on.
- **Data Processed:** Cloudflare processes your IP address and request metadata to deliver the website and protect against security threats.
- **Web Analytics:** We use Cloudflare Web Analytics to count visits and measure how quickly pages load. It sets no cookies, does not use your IP address or browser details to identify or fingerprint you, and only reports totals (such as page views, pages visited, browser type, country and load times).
- **Privacy Policy:** [cloudflare.com/privacypolicy](https://www.cloudflare.com/privacypolicy/)

## Third-Party Services

While we proxy some data, your browser connects directly to the following services to render maps, tiles, and widgets. These services receive standard web request data (IP address, User Agent).

### Schedule Data

**OpenF1**

- **Purpose:** Provides fallback F1 schedule data when the primary provider is unavailable.
- **Data Sent:** Your browser connects directly to the OpenF1 API. Your IP address is visible to OpenF1 as part of this standard web request.
- **Privacy Policy:** [openf1.org](https://openf1.org/)

### Weather Data

**Open-Meteo**

- **Purpose:** Provides detailed weather forecasts for race sessions.
- **Data Sent:** Your browser connects directly to Open-Meteo API. Your IP address is visible to Open-Meteo as part of this standard web request. Coordinates of the selected circuit are sent to fetch local weather.
- **Privacy Policy:** [open-meteo.com/en/features#terms](https://open-meteo.com/en/features#terms)

**LibreWXR**

- **Purpose:** Primary source for precipitation radar, the 1-hour rain forecast, satellite clouds, lightning, storm cells and official weather warnings.
- **Data Sent:** Your browser loads radar and satellite map tiles directly from LibreWXR, so your IP address and the map area you are viewing are visible to LibreWXR as part of these standard web requests. Radar metadata and weather warnings are proxied through our Cloudflare Worker, which sends LibreWXR only the rounded coordinates of the selected circuit (for weather warnings).
- **Privacy Policy:** [librewxr.net](https://librewxr.net/)

**RainViewer**

- **Purpose:** Backup precipitation radar layers, used only when LibreWXR is unavailable.
- **Data Sent:** Only while RainViewer is in use, your browser loads its radar map tiles directly, so your IP address and the map area you are viewing are visible to RainViewer. Radar metadata is proxied through our Cloudflare Worker.
- **Privacy Policy:** [rainviewer.com/privacy](https://www.rainviewer.com/privacy.html)

### Mapping & Assets

**Mapbox**

- **Purpose:** Provides the primary map background tiles and vector rendering.
- **Data Sent:** Your browser connects directly to Mapbox APIs (`api.mapbox.com` and `events.mapbox.com`). Your IP address and request metadata are visible to Mapbox as part of standard web requests.
- **Privacy Policy:** [mapbox.com/legal/privacy](https://www.mapbox.com/legal/privacy/)

**Carto (OpenStreetMap)**

- **Purpose:** Provides the fallback base map background tiles when Mapbox is unavailable.
- **Data Sent:** Your browser fetches map images directly from Carto's CDN.
- **Privacy Policy:** [carto.com/privacy](https://carto.com/privacy/)

**Content Delivery Networks (CDNs)**
To improve performance and reliability, we load standard libraries and assets from public CDNs:

- **Google Fonts:** Serves typography files.
- **FlagCDN:** Serves country flag icons.

### Community & Support

**Buy Me a Coffee**

- **Purpose:** Allows users to support the project via donations.
- **Data Sent:** If you interact with the support widget, Buy Me a Coffee may place cookies and collect data necessary to process payments or maintain the session.
- **Privacy Policy:** [buymeacoffee.com/privacy-policy](https://www.buymeacoffee.com/privacy-policy)

### Data Sources (Proxied)

The following services provide the raw data that we process and cache via Cloudflare. Your device does not connect to them directly for data API calls.

- **Jolpica F1:** Historical and current F1 schedule data (24-hour edge cache; a last-known-good copy is kept for up to 30 days as a fallback if the source is unavailable).
- **TheSportsDB:** Schedule and circuit data for every series other than Formula 1 (refreshed between hourly and monthly depending on how close each round is; the last fetched copy is kept for up to 180 days as a fallback).
- **GitHub (bacinger/f1-circuits):** Stores static track layout files (GeoJSON) (24-hour edge cache).
- **LibreWXR:** Radar metadata (1-minute cache) and weather warnings (5-minute cache). Short-lived backup copies of the metadata (30 minutes) and warnings (1 hour) are kept in case LibreWXR is unavailable.
- **RainViewer:** Backup weather radar metadata (1-minute cache).
- **Leaflet (via Unpkg):** Map interaction library assets (proxied for security, 1-year immutable cache).
- **Mapbox (via Mapbox CDN):** Map interaction library assets (proxied for security, 1-year immutable cache).

## Local Storage

The application stores preference settings locally in your browser to remember your choices between visits:

- **theme:** `light` or `dark`
- **unit:** `metric` or `imperial`
- **language:** your selected locale (e.g., `en-NZ`, `fr`)
- **series:** the racing series you last picked (e.g., `motogp`), shown first on your next visit
- **autoAdvance:** `true` or `false` (remembers if the page moves on to the next session by itself)
- **windOverlay:** `true` or `false` (remembers if the wind animation layer is enabled)
- **radarColour:** the selected radar colour scheme number
- **radarArrows, radarCells, radarLightning, radarSatellite:** `true` or `false` (remembers which extra radar layers are enabled)
- **weatherAlerts:** `true` or `false` (remembers if weather warnings are shown)
- **f1_schedule_cache:** caches the F1 schedule data (7-day cache)
- **series_schedule_cache:** caches the schedule data for every series other than Formula 1 (7-day cache; 5 minutes while the schedule is still loading)
- **mapContextReloadAt:** stored in session storage, which is cleared when you close the tab. Records when the map last reloaded the page after losing its graphics context, so it does so at most once a minute

This data resides solely on your device and is never transmitted to our servers.

## Open Source

This project is open source. You can review our entire codebase to verify these claims:
[github.com/circuit-weather/circuit-weather](https://github.com/circuit-weather/circuit-weather)

## Contact

For privacy-related questions or to report concerns, please open an issue on our GitHub repository.
