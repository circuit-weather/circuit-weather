import { CONFIG } from "../config.js";
import { i18n } from "../i18n/index.js";
import { loadScript, loadStylesheet } from "../utils/loadScript.js";
import { noteApiResponse } from "../utils/apiStatus.js";

// The map libraries and their stylesheets load on demand, so none of them
// blocks the first render. index.html preloads Mapbox GL JS and its CSS, so
// they are already downloading (in parallel with the config request) by the
// time the token arrives. Leaflet is only fetched if Mapbox can't be used.
export const MAPBOX_JS = "/api/assets/mapbox-gl.js";
export const MAPBOX_CSS = "/api/assets/mapbox-gl.css";
export const LEAFLET_JS = "/api/assets/leaflet.js";
export const LEAFLET_JS_INTEGRITY = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
export const LEAFLET_CSS = "/api/assets/leaflet.css";
export const LEAFLET_CSS_INTEGRITY = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";

// How long a visible page waits for the browser to give back a lost WebGL
// context before reloading, and the least time between such reloads
export const CONTEXT_RESTORE_WAIT_MS = 3000;
export const CONTEXT_RELOAD_MIN_INTERVAL_MS = 60000;
const CONTEXT_RELOAD_KEY = 'mapContextReloadAt';

/**
 * Manages the map instance, rendering Mapbox GL JS if available and falling back to Leaflet.
 */
export class MapManager {
  constructor() {
    this.map = null;
    this.isMapbox = false;
    this.tileLayer = null; // Used for Leaflet fallback
    this.resizeObserver = null;
    // Idle retry for a fly issued while the style was loading (see setView)
    this.pendingFly = null;

    // WebGL context loss (see watchContextLoss). onContextRestored is set by the
    // app to rebuild the style and its layers; reloadPage is replaceable in tests.
    this.contextLost = false;
    this.contextRestoreTimer = null;
    this.renderCheckTimer = null;
    this.renderProbe = null;
    this.onContextRestored = null;
    this.reloadPage = () => window.location.reload();
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);

    // Bind the language change handler so we can safely add/remove it
    this.handleLanguageChange = this.handleLanguageChange.bind(this);
  }

  async init() {
    try {
      // Fetch the config to get the mapbox token safely
      // SEC: Add timeout to prevent hanging connections if the API proxy is unresponsive
      const response = await fetch('/api/config', {
          signal: AbortSignal.timeout(5000)
      });
      noteApiResponse(response);
      if (!response.ok) throw new Error('Failed to fetch config');
      const config = await response.json();

      if (!config.mapboxToken) {
        console.warn('Mapbox token is missing. Please ensure MAPBOX_ACCESS_TOKEN is set as a Secret in the Cloudflare dashboard (Workers & Pages → your Worker → Settings → Variables and Secrets).');
        throw new Error('Mapbox token not available');
      }

      await Promise.all([
        loadStylesheet(MAPBOX_CSS),
        typeof mapboxgl === "undefined" ? loadScript(MAPBOX_JS) : null,
      ]);
      await this.initMapbox(config.mapboxToken);
    } catch (error) {
      const rawMessage = error.message || String(error);
      const sanitizedMessage = rawMessage.replace(/access_token=[^&]+/g, 'access_token=***');

      console.warn('Mapbox initialization failed, falling back to Leaflet:', sanitizedMessage);

      await Promise.all([
        loadStylesheet(LEAFLET_CSS, { integrity: LEAFLET_CSS_INTEGRITY }),
        typeof L === "undefined" ? loadScript(LEAFLET_JS, { integrity: LEAFLET_JS_INTEGRITY }) : null,
      ]);
      this.initLeaflet();
    }

    // Listen for i18n language changes
    document.addEventListener('i18n:change', this.handleLanguageChange);

    return this.map;
  }

  async initMapbox(token) {
    mapboxgl.accessToken = token;

    const theme = document.documentElement.getAttribute("data-theme") || "light";
    const styleUrl = theme === "dark" ? CONFIG.mapboxStyleDark : CONFIG.mapboxStyleLight;

    return new Promise((resolve, reject) => {
      this.map = new mapboxgl.Map({
        container: 'map',
        style: styleUrl,
        center: [CONFIG.defaultCenter[1], CONFIG.defaultCenter[0]], // Mapbox is [lng, lat]
        zoom: CONFIG.defaultZoom - 1, // Mapbox zoom is roughly Leaflet zoom - 1
        attributionControl: true
      });

      this.map.on('load', () => {
        this.isMapbox = true;
        this.watchContextLoss();
        this.setupResizeObserver();
        this.createMapboxZoomControl();
        this.applyMapLanguage(this.getMapboxLanguageCode(i18n.locale));
        resolve(this.map);
      });

      this.map.on('error', (e) => {
        // Only reject if the map hasn't loaded yet. If it errors later, we log it.
        if (!this.isMapbox) {
          reject(new Error(e.error?.message || 'Mapbox failed to load'));
        } else {
          console.error("Mapbox runtime error:", e);
        }
      });
    });
  }

  initLeaflet() {
    // Clean up map container if it already has mapbox DOM elements
    const mapContainer = document.getElementById("map");
    if (mapContainer) {
      mapContainer.textContent = '';
      mapContainer.className = 'map'; // reset classes
    }

    this.isMapbox = false;
    this.map = L.map("map", {
      center: CONFIG.defaultCenter,
      zoom: CONFIG.defaultZoom,
      zoomControl: true,
    });

    this.setupResizeObserver();

    this.setTheme(
      document.documentElement.getAttribute("data-theme") || "light",
    );
  }

  setupResizeObserver() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    const mapContainer = document.getElementById("map");
    if (mapContainer && window.ResizeObserver) {
      let rafId = null;
      this.resizeObserver = new ResizeObserver(() => {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          if (this.map) {
            if (this.isMapbox) {
              this.map.resize();
            } else {
              this.map.invalidateSize();
            }
          }
          rafId = null;
        });
      });
      this.resizeObserver.observe(mapContainer);
    }
  }

  /**
   * Creates custom zoom buttons for the Mapbox map using the same class names and
   * structure as the Leaflet zoom control, so all existing CSS and RecentreControl
   * injection work without modification.
   */
  createMapboxZoomControl() {
    const mapContainer = document.getElementById('map');
    if (!mapContainer) return;

    const zoomControl = document.createElement('div');
    zoomControl.className = 'leaflet-control-zoom mapbox-zoom-control';

    const zoomIn = document.createElement('button');
    zoomIn.className = 'leaflet-control-zoom-in';
    zoomIn.setAttribute('type', 'button');
    zoomIn.setAttribute('aria-label', i18n.t('map.zoomIn'));
    zoomIn.setAttribute('title', i18n.t('map.zoomIn'));
    zoomIn.textContent = '+';

    const zoomOut = document.createElement('button');
    zoomOut.className = 'leaflet-control-zoom-out';
    zoomOut.setAttribute('type', 'button');
    zoomOut.setAttribute('aria-label', i18n.t('map.zoomOut'));
    zoomOut.setAttribute('title', i18n.t('map.zoomOut'));
    zoomOut.textContent = '−';

    zoomIn.addEventListener('click', () => this.map.zoomIn());
    zoomOut.addEventListener('click', () => this.map.zoomOut());

    // Stop map interactions when clicking control buttons
    [zoomIn, zoomOut].forEach(btn => {
      btn.addEventListener('mousedown', e => e.stopPropagation());
      btn.addEventListener('dblclick', e => e.stopPropagation());
    });

    zoomControl.appendChild(zoomIn);
    zoomControl.appendChild(zoomOut);
    mapContainer.appendChild(zoomControl);
  }

  destroy() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    document.removeEventListener('i18n:change', this.handleLanguageChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.clearContextCheck();

    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  /**
   * @param {string} theme
   * @param {{rebuild?: boolean}} [options] rebuild reloads the style even when it
   *   is unchanged (Mapbox otherwise diffs it into a no-op), e.g. after a lost
   *   WebGL context
   */
  setTheme(theme, { rebuild = false } = {}) {
    if (this.isMapbox) {
      const styleUrl = theme === "dark" ? CONFIG.mapboxStyleDark : CONFIG.mapboxStyleLight;
      if (rebuild) {
        this.map.setStyle(styleUrl, { diff: false });
      } else {
        this.map.setStyle(styleUrl);
      }

      return new Promise((resolve) => {
        // Re-apply the current language after the new style loads.
        this.map.once('style.load', () => {
          this.applyMapLanguage(this.getMapboxLanguageCode(i18n.locale));
          resolve();
        });
      });
    } else {
      const tileUrl = theme === "dark" ? CONFIG.mapTilesDark : CONFIG.mapTiles;

      if (this.tileLayer) this.map.removeLayer(this.tileLayer);

      this.tileLayer = L.tileLayer(tileUrl, {
        attribution:
          '© <a href="https://carto.com/" target="_blank" rel="noopener noreferrer">CARTO</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OSM</a>',
        maxZoom: 18,
        subdomains: "abcd",
      });
      this.tileLayer.addTo(this.map);
      return Promise.resolve();
    }
  }

  setView(lat, lng, zoom = CONFIG.circuitZoom) {
    if (!this.map) return;

    if (this.isMapbox) {
      this.cancelPendingFly();
      const fly = () => this.map.flyTo({
        center: [lng, lat],
        zoom: zoom - 1, // Adjust zoom level
        essential: true // Don't skip the move under prefers-reduced-motion
      });

      // Mapbox silently drops camera commands issued while a style is still
      // loading (e.g. the initial theme apply), so fly again once the map goes
      // idle if this one never started. isStyleLoaded() is also false while any
      // tiles load, which with animated radar can last until the next frame
      // swap, so never wait for idle before flying: switching circuits quickly
      // used to queue flies that ran late or not at all.
      if (!this.map.isStyleLoaded()) {
        const retry = () => {
          this.cancelPendingFly();
          fly();
        };
        // Any move (this fly starting, or the user panning) makes a retry unneeded
        const moved = () => this.cancelPendingFly();
        this.map.once('idle', retry);
        this.map.once('movestart', moved);
        this.pendingFly = { retry, moved };
      }
      fly();
    } else {
      this.map.setView([lat, lng], zoom);
    }
  }

  /**
   * Recovers from a lost WebGL context, which left the map blank (basemap,
   * radar, circles and track) with every HTML control still showing. Android
   * drops the contexts of pages left in the background, e.g. a PWA reopened
   * after a while.
   *
   * Mapbox GL JS (v3.0.1) only rebuilds its renderer when the context comes
   * back, not the tiles, images and glyphs that were in the old one, so the
   * whole style is rebuilt. If the context doesn't come back while the page is
   * visible, the page is reloaded: the URL holds the round and session.
   *
   * Firefox for Android can also lose the context without telling the page
   * (no webglcontextlost event), or hand back one that draws nothing, so each
   * time the page is seen again the map checks that it still draws (see
   * checkRender).
   */
  watchContextLoss() {
    this.map.on('webglcontextlost', () => {
      this.contextLost = true;
      this.clearRenderCheck();
      this.scheduleContextCheck();
    });
    this.map.on('webglcontextrestored', () => {
      this.contextLost = false;
      this.clearContextCheck();
      if (this.onContextRestored) this.onContextRestored();
    });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  handleVisibilityChange() {
    if (this.contextLost) {
      this.scheduleContextCheck();
    } else if (document.visibilityState === 'visible') {
      this.scheduleRenderCheck();
    } else {
      this.clearRenderCheck();
    }
  }

  /** Gives the browser a few seconds of visibility to restore the context. */
  scheduleContextCheck() {
    this.clearContextCheck();
    if (document.visibilityState !== 'visible') return;
    this.contextRestoreTimer = setTimeout(() => {
      this.contextRestoreTimer = null;
      if (this.contextLost && document.visibilityState === 'visible') this.reloadAfterContextLoss();
    }, CONTEXT_RESTORE_WAIT_MS);
  }

  clearContextCheck() {
    if (this.contextRestoreTimer) {
      clearTimeout(this.contextRestoreTimer);
      this.contextRestoreTimer = null;
    }
    this.clearRenderCheck();
  }

  /**
   * Checks the map still draws once the page has been visible for a few
   * seconds (after a context loss the browser announced, the restore handlers
   * deal with it instead).
   * @param {boolean} [rebuilt] the style was already rebuilt once for a blank map
   */
  scheduleRenderCheck(rebuilt = false) {
    this.clearRenderCheck();
    this.renderCheckTimer = setTimeout(() => {
      this.renderCheckTimer = null;
      this.checkRender(rebuilt);
    }, CONTEXT_RESTORE_WAIT_MS);
  }

  clearRenderCheck() {
    if (this.renderCheckTimer) {
      clearTimeout(this.renderCheckTimer);
      this.renderCheckTimer = null;
    }
    if (this.renderProbe && this.map) this.map.off('render', this.renderProbe);
    this.renderProbe = null;
  }

  /**
   * Catches a context lost without an event (isContextLost() is true) and one
   * that draws nothing: both map styles paint an opaque background, so a frame
   * whose centre pixel is fully transparent drew nothing. A blank map gets its
   * style rebuilt once; if it is still blank, the page reloads.
   */
  checkRender(rebuilt = false) {
    if (!this.map || this.contextLost || document.visibilityState !== 'visible') return;

    const gl = this.getGL();
    if (!gl) return;
    if (gl.isContextLost()) {
      console.warn('Map WebGL context lost without an event; reloading');
      this.contextLost = true;
      this.reloadAfterContextLoss();
      return;
    }

    this.renderProbe = () => {
      // The background layer is drawn as soon as the style itself has loaded
      if (!this.map.style?._loaded) return;
      this.map.off('render', this.renderProbe);
      this.renderProbe = null;
      if (this.contextLost || !this.isFrameBlank(gl)) return;

      if (!rebuilt && this.onContextRestored) {
        console.warn('Map drew a blank frame; rebuilding the style');
        this.onContextRestored();
        this.scheduleRenderCheck(true);
      } else {
        console.warn('Map still blank after rebuilding; reloading');
        this.reloadAfterContextLoss();
      }
    };
    this.map.on('render', this.renderProbe);
    this.map.triggerRepaint();
  }

  /** The map's WebGL context (getContext hands back the one Mapbox created). */
  getGL() {
    try {
      const canvas = this.map.getCanvas();
      return canvas.getContext('webgl2') || canvas.getContext('webgl');
    } catch {
      return null;
    }
  }

  /**
   * Reads the centre pixel of the frame just drawn (call from a 'render'
   * handler, before the browser composites and clears the drawing buffer).
   * Only the default framebuffer can tell, so anything else counts as drawn.
   */
  isFrameBlank(gl) {
    try {
      if (gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null) return false;
      const pixel = new Uint8Array(4);
      gl.readPixels(
        Math.floor(gl.drawingBufferWidth / 2), Math.floor(gl.drawingBufferHeight / 2),
        1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[3] === 0;
    } catch {
      return false;
    }
  }

  /** Reloads at most once a minute, so a device that keeps losing WebGL doesn't loop. */
  reloadAfterContextLoss() {
    try {
      const last = Number(sessionStorage.getItem(CONTEXT_RELOAD_KEY));
      if (Number.isFinite(last) && Date.now() - last < CONTEXT_RELOAD_MIN_INTERVAL_MS) return;
      sessionStorage.setItem(CONTEXT_RELOAD_KEY, String(Date.now()));
    } catch {
      // Without storage there's no loop guard: leave the map as it is
      return;
    }
    this.reloadPage();
  }

  /** Drops the idle retry armed by a previous setView, so only the latest circuit is flown to. */
  cancelPendingFly() {
    if (!this.pendingFly || !this.map) return;
    this.map.off('idle', this.pendingFly.retry);
    this.map.off('movestart', this.pendingFly.moved);
    this.pendingFly = null;
  }

  handleLanguageChange(e) {
    if (this.isMapbox) {
      this.applyMapLanguage(this.getMapboxLanguageCode(e.detail.locale));
    }
  }

  /**
   * Updates map label layers to display names in the given language.
   *
   * The mapbox-gl-language plugin is incompatible with Mapbox GL JS v3 / Standard styles —
   * it was written for the v1/v2 era and only partially works (CJK scripts happen to match
   * its heuristics but Latin-script languages do not). We use setLayoutProperty directly
   * instead, which is the approach Mapbox recommends for v3.
   *
   * @param {string} lang - A Mapbox-supported language code e.g. 'en', 'fr', 'ja', 'zh-Hans'
   */
  applyMapLanguage(lang) {
    if (!this.map || !this.isMapbox) return;

    const nameField = lang === 'mul' ? 'name' : `name_${lang}`;
    // Use coalesce so labels fall back to the local name if no translation exists
    const textField = ['coalesce', ['get', nameField], ['get', 'name']];

    this.map.getStyle().layers.forEach(layer => {
      if (layer.type !== 'symbol') return;
      const field = this.map.getLayoutProperty(layer.id, 'text-field');
      if (!field) return;
      // Only update layers that already have a name expression — avoids touching
      // layers that use text-field for non-place labels (e.g. route numbers)
      const fieldStr = JSON.stringify(field);
      if (fieldStr.includes('"name') || fieldStr.includes("'name")) {
        try {
          this.map.setLayoutProperty(layer.id, 'text-field', textField);
        } catch {
          // Some layers in the Standard style are slot-managed and cannot be updated directly
        }
      }
    });
  }

  getMapboxLanguageCode(locale) {
    // Maps app locale codes to Mapbox vector tile name field suffixes.
    // Supported fields in Mapbox Streets v8: name_ar, name_de, name_en, name_es,
    // name_fr, name_it, name_ja, name_ko, name_pt, name_ru, name_vi, name_zh-Hans, name_zh-Hant
    const base = locale.split('-')[0];

    if (base === 'zh') {
      return 'zh-Hans'; // Simplified Chinese
    }

    const supported = ['ar', 'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ko', 'vi'];
    if (supported.includes(base)) {
      return base;
    }

    return 'en'; // Fallback
  }
}
