/**
 * Circuit Weather - Configuration & Constants
 */

export const CONFIG = {
    f1ApiBase: '/api/f1',
    // Other series (TheSportsDB via the Worker - see src/handlers/schedule.js)
    scheduleApiBase: '/api/schedule',
    // Radar metadata (LibreWXR, with RainViewer as a fallback - see src/radar-providers.js)
    rainViewerApi: '/api/radar',
    // Radar and satellite tiles load straight from the providers (both send
    // Access-Control-Allow-Origin: *). Proxying them made every tile a Worker
    // request, which used up the Workers free plan's daily limit.
    LIBREWXR_TILE_HOST: 'https://api.librewxr.net',
    RAINVIEWER_TILE_HOST: 'https://tilecache.rainviewer.com',
    alertsApi: '/api/alerts',
    trackApi: '/api/track',
    weatherApi: 'https://api.open-meteo.com/v1/forecast',
    // Use Carto basemaps (reliable, free, no key) - used as fallback
    mapTiles: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    mapTilesDark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',

    // Mapbox vector styles
    mapboxStyleLight: 'mapbox://styles/mapbox/streets-v12',
    mapboxStyleDark: 'mapbox://styles/mapbox/dark-v11',

    defaultCenter: [48.8566, 2.3522],
    defaultZoom: 3,
    circuitZoom: 10,
    radarOpacity: 0.65,
    // Used when the radar metadata does not report a max zoom (RainViewer free tier limit)
    RADAR_FALLBACK_MAX_ZOOM: 7,
    // Radar data is ~1 km resolution and a 512px tile at zoom 8 is already ~300 m/px,
    // so higher tile zooms only add smoothing. Every animation frame is its own layer,
    // so each extra zoom level multiplies tile requests and decoded images (~4x per level).
    RADAR_MAX_TILE_ZOOM: 8,
    RADAR_DEFAULT_COLOUR: 2, // Universal Blue
    RADAR_ATTRIBUTION: Object.freeze({
        librewxr: 'Radar &copy; <a href="https://librewxr.net" target="_blank" rel="noopener noreferrer">LibreWXR</a> (CC BY 4.0), Radar-DPC',
        rainviewer: 'Radar &copy; <a href="https://www.rainviewer.com" target="_blank" rel="noopener noreferrer">RainViewer</a>',
    }),
    // Satellite imagery is coarse; capping its zoom saves requests without losing detail
    SATELLITE_MAX_ZOOM: 8,
    satelliteOpacity: 0.55,
    // Speed options: slower = higher ms, faster = lower ms
    radarSpeeds: [
        { label: '0.5x', speed: 2000 },
        { label: '1x', speed: 1000 },
        { label: '2x', speed: 500 }
    ],
    defaultSpeedIndex: 1, // Start at 1x

    // Time Constants
    ONE_MINUTE_MS: 60000,
    RACE_DURATION_BUFFER_HOURS: 4, // Assume race + podium + post-race takes ~4 hours
    // Fallback when a race has no session time: getRaceEndTime() adds this many hours
    // to the parsed race date, keeping the round "current" for nearly a full day
    RACE_DAY_END_HOUR: 23,
    // 5 minutes: keeps live weather fresh without hitting Open-Meteo rate limits
    WEATHER_REFRESH_INTERVAL_MS: 300000,
    // 15 minutes: forecasts move slower than live weather. WeatherClient reads this same
    // constant as its cacheTTL, so a scheduled refresh never lands on a still-cached entry
    SESSION_FORECAST_REFRESH_INTERVAL_MS: 900000,
    LIVE_WEATHER_DEBOUNCE_MS: 400, // Collapse rapid circuit changes into one Open-Meteo request
    // Open-Meteo forecast requests: a slow mobile connection can miss the first
    // timeout, so one retry follows a timeout or network failure (never an HTTP
    // error, so a 429 isn't made worse), with longer to finish
    WEATHER_FETCH_TIMEOUT_MS: 5000,
    WEATHER_RETRY_DELAY_MS: 1000,
    WEATHER_RETRY_TIMEOUT_MS: 10000,
    TILE_LOAD_TIMEOUT_MS: 3000, // 3 seconds
    MIN_POLL_DELAY_MS: 30000, // 30 seconds
    WEATHER_CACHE_MAX_ENTRIES: 50,
    ALERTS_REFRESH_INTERVAL_MS: 300000, // 5 minutes, matches the worker's alerts cache

    // Wind overlay (animated flow particles over the map)
    WIND_FIELD_GRID: 6, // Grid is N x N points (one batched Open-Meteo request)
    WIND_MIN_ZOOM: 6, // Hide wind overlay below this zoom level (too coarse to be useful)
    WIND_FIELD_PARTICLES: 800,
    WIND_FIELD_PARTICLE_LIFE: 4, // Seconds before a particle respawns
    WIND_FIELD_FADE: 0.06, // Trail fade per frame (higher = shorter trails)
    WIND_FIELD_SPEED_GAIN: 1000, // Visual speed-up factor for advection
};
// SEC: Prevent runtime tampering with configuration
Object.freeze(CONFIG);

// Selectable series (the options in index.html #seriesSelect). The id is the first
// URL segment (/f2/3/feature-race). F1 comes from Jolpica (F1API); the rest from
// /api/schedule/{id} (SeriesAPI), which must list the same ids in src/thesportsdb.js.
export const SERIES_IDS = Object.freeze(['f1', 'f2', 'f3', 'fe', 'wec', 'imsa', 'supercars', 'indycar', 'nascar', 'motogp', 'wsbk']);

// Country code mappings for flags (ISO 3166-1 alpha-2)
export const COUNTRY_CODES = {
    'Argentina': 'ar', 'Australia': 'au', 'Austria': 'at', 'Azerbaijan': 'az',
    'Bahrain': 'bh', 'Belgium': 'be', 'Brazil': 'br', 'Canada': 'ca',
    'China': 'cn', 'France': 'fr', 'Germany': 'de', 'Hungary': 'hu',
    'India': 'in', 'Italy': 'it', 'Japan': 'jp', 'Korea': 'kr',
    'Malaysia': 'my', 'Mexico': 'mx', 'Monaco': 'mc', 'Morocco': 'ma',
    'Netherlands': 'nl', 'Portugal': 'pt', 'Qatar': 'qa', 'Russia': 'ru',
    'Saudi Arabia': 'sa', 'Singapore': 'sg', 'South Africa': 'za',
    'South Korea': 'kr', 'Spain': 'es', 'Thailand': 'th', 'Turkey': 'tr',
    'UAE': 'ae', 'UK': 'gb', 'USA': 'us', 'Vietnam': 'vn',
    // Long-form names (e.g. from the OpenF1 fallback)
    'Great Britain': 'gb', 'United Arab Emirates': 'ae',
    'United Kingdom': 'gb', 'United States': 'us',
    // Other countries on the TheSportsDB series calendars (see docs/thesportsdb-data-checklist.md)
    'Chile': 'cl', 'Czechia': 'cz', 'Hong Kong': 'hk', 'Indonesia': 'id',
    'Kazakhstan': 'kz', 'New Zealand': 'nz', 'San Marino': 'sm', 'Slovakia': 'sk',
    'Switzerland': 'ch', 'Uruguay': 'uy',
    // Spelling variants TheSportsDB uses for some venues
    'Czech Republic': 'cz', 'England': 'gb-eng', 'Scotland': 'gb-sct', 'Wales': 'gb-wls',
    'The Netherlands': 'nl', 'Holland': 'nl', 'Türkiye': 'tr', 'Republic of Korea': 'kr',
    'US': 'us', 'U.S.A.': 'us',
};
// SEC: Prevent runtime tampering with country codes
Object.freeze(COUNTRY_CODES);

// Circuit ID Mapping (Ergast -> bacinger/f1-circuits)
// Keys must match Ergast Circuit IDs
export const CIRCUIT_MAP = {
    'albert_park': 'au-1953',
    'americas': 'us-2012',
    'bahrain': 'bh-2002',
    'baku': 'az-2016',
    'catalunya': 'es-1991',
    'hungaroring': 'hu-1986',
    'imola': 'it-1953',
    'interlagos': 'br-1940',
    'istanbul': 'tr-2005',
    'jeddah': 'sa-2021',
    'las_vegas': 'us-2023',
    'losail': 'qa-2004',
    'madring': 'es-2026',
    'marina_bay': 'sg-2008',
    'miami': 'us-2022',
    'monaco': 'mc-1929',
    'monza': 'it-1922',
    'nurburgring': 'de-1927', // Historic
    'portimao': 'pt-2008',
    'red_bull_ring': 'at-1969',
    'ricard': 'fr-1969', // Historic
    'rodriguez': 'mx-1962',
    'sepang': 'my-1999', // Historic
    'shanghai': 'cn-2004',
    'silverstone': 'gb-1948',
    'sochi': 'ru-2014', // Historic
    'spa': 'be-1925',
    'suzuka': 'jp-1962',
    'vegas': 'us-2023', // Jolpica's ID for las_vegas
    'villeneuve': 'ca-1978',
    'yas_marina': 'ae-2009',
    'zandvoort': 'nl-1948'
};
// SEC: Prevent runtime tampering with circuit mappings
Object.freeze(CIRCUIT_MAP);
