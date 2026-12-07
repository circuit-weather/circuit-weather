import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CONFIG } from "../public/src/config.js";

// Mock Mapbox
const mapboxMapMock = {
  on: vi.fn(),
  once: vi.fn(),
  off: vi.fn(),
  setStyle: vi.fn(),
  flyTo: vi.fn(),
  isStyleLoaded: vi.fn(() => true),
  resize: vi.fn(),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  remove: vi.fn(),
  getStyle: vi.fn(() => ({
    layers: []
  })),
  getLayoutProperty: vi.fn(),
  setLayoutProperty: vi.fn(),
};

// Use a variable we can modify instead of stubbing directly initially to handle
// how mock implementations are scoped per test block
const mapboxglMock = {
  Map: vi.fn(function () { return mapboxMapMock; }),
  accessToken: ''
};

vi.stubGlobal("mapboxgl", mapboxglMock);

// Mock Leaflet (L)
const mapMock = {
  setView: vi.fn(),
  removeLayer: vi.fn(),
  invalidateSize: vi.fn(),
  addLayer: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  remove: vi.fn(),
};

const tileLayerMock = {
  addTo: vi.fn(),
  remove: vi.fn(),
};

const leafletMock = {
  map: vi.fn(() => mapMock),
  tileLayer: vi.fn(() => tileLayerMock),
};

vi.stubGlobal("L", leafletMock);

// Mock DOM
const createMockElement = (id) => ({
  id,
  getAttribute: vi.fn(),
  style: {},
});

const documentMock = {
  getElementById: vi.fn((id) => createMockElement(id)),
  documentElement: {
    getAttribute: vi.fn((attr) => (attr === "data-theme" ? "light" : null)),
  },
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

vi.stubGlobal("document", documentMock);

// Mock ResizeObserver
let resizeCallback;
const resizeObserverMock = vi.fn(function (cb) {
  resizeCallback = cb;
  return {
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  };
});

// Important: Mock window to include ResizeObserver as the code checks window.ResizeObserver
vi.stubGlobal("ResizeObserver", resizeObserverMock);
vi.stubGlobal("window", {
  ResizeObserver: resizeObserverMock,
  addEventListener: vi.fn(),
  matchMedia: vi.fn().mockReturnValue({ matches: false }),
});

vi.stubGlobal("requestAnimationFrame", vi.fn((cb) => setTimeout(cb, 0)));

vi.mock("../public/src/utils/loadScript.js", () => ({
  loadScript: vi.fn().mockResolvedValue(),
  loadStylesheet: vi.fn().mockResolvedValue(),
}));

// Import the class under test
const { MapManager, MAPBOX_JS, MAPBOX_CSS, LEAFLET_JS, LEAFLET_JS_INTEGRITY, LEAFLET_CSS, LEAFLET_CSS_INTEGRITY, CONTEXT_RESTORE_WAIT_MS } = await import("../public/src/map/MapManager.js");
const { loadScript, loadStylesheet } = await import("../public/src/utils/loadScript.js");

describe("MapManager", () => {
  let mapManager;
  let consoleWarnSpy;
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    mapManager = new MapManager();
    resizeCallback = null; // Reset callback
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it("should initialize the map with default configuration (fallback to Leaflet)", async () => {
    // Mock the fetch call to fail so it falls back to Leaflet
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    const map = await mapManager.init();

    expect(leafletMock.map).toHaveBeenCalledWith("map", {
      center: CONFIG.defaultCenter,
      zoom: CONFIG.defaultZoom,
      zoomControl: true,
    });
    expect(map).toBe(mapMock);

    // Verify ResizeObserver was set up
    expect(resizeObserverMock).toHaveBeenCalled();
    const observerInstance = resizeObserverMock.mock.results[0].value;
    expect(observerInstance.observe).toHaveBeenCalled();

    // Verify initial theme setting (defaults to light)
    expect(leafletMock.tileLayer).toHaveBeenCalledWith(
      CONFIG.mapTiles,
      expect.any(Object),
    );
    expect(tileLayerMock.addTo).toHaveBeenCalledWith(mapMock);
  });

  it("should set theme correctly (dark)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await mapManager.init();
    vi.clearAllMocks(); // clear initial calls

    mapManager.setTheme("dark");

    expect(leafletMock.tileLayer).toHaveBeenCalledWith(
      CONFIG.mapTilesDark,
      expect.objectContaining({
        maxZoom: 18,
        subdomains: "abcd",
      }),
    );
    expect(tileLayerMock.addTo).toHaveBeenCalledWith(mapMock);
  });

  it("should remove existing tile layer when setting new theme", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await mapManager.init(); // This sets the initial tile layer
    vi.clearAllMocks(); // Clear mocks to reset counts

    // Mock that we have a tile layer set
    const oldTileLayer = mapManager.tileLayer;

    mapManager.setTheme("dark");

    expect(mapMock.removeLayer).toHaveBeenCalledWith(oldTileLayer);
    expect(leafletMock.tileLayer).toHaveBeenCalledTimes(1); // One new layer created
  });

  it("should update view with setView", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await mapManager.init();
    const lat = 51.505;
    const lng = -0.09;
    const zoom = 13;

    mapManager.setView(lat, lng, zoom);

    expect(mapMock.setView).toHaveBeenCalledWith([lat, lng], zoom);
  });

  it("should use default circuit zoom in setView if not provided", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await mapManager.init();
    const lat = 51.505;
    const lng = -0.09;

    mapManager.setView(lat, lng);

    expect(mapMock.setView).toHaveBeenCalledWith(
      [lat, lng],
      CONFIG.circuitZoom,
    );
  });

  it("should invalidate map size when ResizeObserver triggers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await mapManager.init();

    // Ensure callback was captured
    expect(resizeCallback).toBeDefined();

    // Trigger the resize callback
    resizeCallback();

    // Advance timers so setTimeout(cb, 0) runs
    vi.advanceTimersByTime(0);

    expect(mapMock.invalidateSize).toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("should resize mapbox map when ResizeObserver triggers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ mapboxToken: 'test-token' })
    }));

    const mockContainer = createMockElement('map');
    mockContainer.appendChild = vi.fn();
    documentMock.getElementById.mockReturnValue(mockContainer);

    const mockZoomControl = createMockElement('zoomControl');
    mockZoomControl.appendChild = vi.fn();
    const mockZoomIn = createMockElement('zoomIn');
    mockZoomIn.setAttribute = vi.fn();
    mockZoomIn.addEventListener = vi.fn();
    const mockZoomOut = createMockElement('zoomOut');
    mockZoomOut.setAttribute = vi.fn();
    mockZoomOut.addEventListener = vi.fn();

    const originalCreateElement = document.createElement;
    document.createElement = vi.fn()
      .mockReturnValueOnce(mockZoomControl)
      .mockReturnValueOnce(mockZoomIn)
      .mockReturnValueOnce(mockZoomOut);

    // need load event to resolve initMapbox
    mapboxMapMock.on.mockImplementation((event, callback) => {
      if (event === 'load') callback();
    });

    await mapManager.init();

    // Ensure callback was captured
    expect(resizeCallback).toBeDefined();

    // Trigger the resize callback
    resizeCallback();

    // Advance timers so setTimeout(cb, 0) runs
    vi.advanceTimersByTime(0);

    expect(mapManager.isMapbox).toBe(true);
    expect(mapboxMapMock.resize).toHaveBeenCalled();

    document.createElement = originalCreateElement;
    vi.useRealTimers();
  });

  it("should handle missing map container gracefully during init", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

    // Set up mock before init
    resizeObserverMock.mockClear();

    // We need to return null specifically when getElementById('map') is called inside setupResizeObserver
    documentMock.getElementById.mockImplementation((id) => {
        if (id === 'map') return null;
        return createMockElement(id);
    });

    await mapManager.init();

    // Since the container is null, ResizeObserver should not be instantiated
    expect(resizeObserverMock).not.toHaveBeenCalled();
    expect(mapManager.resizeObserver).toBeNull();

    // Reset mock
    documentMock.getElementById.mockImplementation((id) => createMockElement(id));
  });

  it("should disconnect the ResizeObserver and set it to null when destroyed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    resizeObserverMock.mockClear();

    await mapManager.init();

    // Check if observer exists before testing disconnect
    if (resizeObserverMock.mock.results && resizeObserverMock.mock.results.length > 0) {
      const observerInstance = resizeObserverMock.mock.results[0].value;
      expect(mapManager.resizeObserver).toBe(observerInstance);

      mapManager.destroy();

      expect(observerInstance.disconnect).toHaveBeenCalled();
      expect(mapManager.resizeObserver).toBeNull();
    } else {
      mapManager.destroy();
      expect(mapManager.resizeObserver).toBeNull();
    }
  });

  it("should not throw an error if destroyed without a ResizeObserver", () => {
    document.removeEventListener = vi.fn();
    mapManager.destroy();
    expect(mapManager.resizeObserver).toBeNull();
  });

  it("should default to light theme if data-theme attribute is missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    // Mock getAttribute to return null
    const originalGetAttribute = documentMock.documentElement.getAttribute;
    documentMock.documentElement.getAttribute = vi.fn().mockReturnValue(null);

    await mapManager.init();

    expect(leafletMock.tileLayer).toHaveBeenCalledWith(
      CONFIG.mapTiles,
      expect.any(Object),
    );

    // Restore mock
    documentMock.documentElement.getAttribute = originalGetAttribute;
  });

  describe("Mapbox functionality", () => {
    let mockFetch;

    beforeEach(() => {
      mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ mapboxToken: 'test-token' })
      });
      vi.stubGlobal("fetch", mockFetch);
      // Reset mapboxgl mock properties since we're using the global stub
      mapboxglMock.Map.mockClear();
      mapboxglMock.accessToken = '';

      // Reset mapbox map mock as well to prevent spillover
      Object.values(mapboxMapMock).forEach(mockFn => {
        if (vi.isMockFunction(mockFn)) mockFn.mockClear();
      });
      mapboxMapMock.getStyle.mockReturnValue({ layers: [] });
    });

    it("should initialize Mapbox successfully", async () => {
      const mockZoomIn = createMockElement('zoomIn');
      const mockZoomOut = createMockElement('zoomOut');
      const mockZoomControl = createMockElement('zoomControl');
      mockZoomControl.appendChild = vi.fn();
      mockZoomIn.setAttribute = vi.fn();
      mockZoomOut.setAttribute = vi.fn();
      mockZoomIn.addEventListener = vi.fn();
      mockZoomOut.addEventListener = vi.fn();

      const originalCreateElement = document.createElement;
      document.createElement = vi.fn()
        .mockReturnValueOnce(mockZoomControl)
        .mockReturnValueOnce(mockZoomIn)
        .mockReturnValueOnce(mockZoomOut);

      // Setup mock to immediately resolve 'load' event synchronously to allow init to resolve Mapbox Map
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
      });

      // We need to ensure that getElementById('map') returns an object with appendChild
      // because `createMapboxZoomControl` depends on it.
      const mockContainer = createMockElement('map');
      mockContainer.appendChild = vi.fn();
      documentMock.getElementById.mockReturnValue(mockContainer);

      const map = await mapManager.init();

      expect(mockFetch).toHaveBeenCalledWith('/api/config', expect.objectContaining({ signal: expect.any(AbortSignal) }));
      expect(globalThis.mapboxgl.accessToken).toBe('test-token');
      expect(mapboxglMock.Map).toHaveBeenCalledWith({
        container: 'map',
        style: CONFIG.mapboxStyleLight,
        center: [CONFIG.defaultCenter[1], CONFIG.defaultCenter[0]],
        zoom: CONFIG.defaultZoom - 1,
        attributionControl: true
      });

      expect(map).toBe(mapboxMapMock);
      expect(mapManager.isMapbox).toBe(true);
      expect(resizeObserverMock).toHaveBeenCalled();

      document.createElement = originalCreateElement;
    });

    it("should fallback and resolve to leaflet on Mapbox error before load", async () => {
      // Setup mock to immediately invoke error handler before load completes
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'error') callback({ error: { message: 'Network error' } });
      });

      // The Mapbox promise should reject, caught by init(), calling initLeaflet()
      const map = await mapManager.init();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox initialization failed, falling back to Leaflet:',
        'Network error'
      );
      // It falls back to Leaflet if Mapbox init fails
      expect(leafletMock.map).toHaveBeenCalled();
      expect(mapManager.isMapbox).toBe(false);
      expect(map).toBe(mapMock); // Leaflet mock
    });

    it("should sanitize access_token from error messages when Mapbox initialization fails", async () => {
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'error') {
          callback({ error: { message: 'Failed fetching style at https://api.mapbox.com/styles/v1/user/style?access_token=pk.secret_12345&other=1' } });
        }
      });

      const map = await mapManager.init();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox initialization failed, falling back to Leaflet:',
        'Failed fetching style at https://api.mapbox.com/styles/v1/user/style?access_token=***&other=1'
      );
      expect(leafletMock.map).toHaveBeenCalled();
      expect(mapManager.isMapbox).toBe(false);
      expect(map).toBe(mapMock);
    });

    it("should handle error fallback when initMapbox rejects with a non-Error object or string", async () => {
      vi.spyOn(mapManager, 'initMapbox').mockRejectedValue('String error without message property');

      const map = await mapManager.init();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox initialization failed, falling back to Leaflet:',
        'String error without message property'
      );
      expect(leafletMock.map).toHaveBeenCalled();
      expect(mapManager.isMapbox).toBe(false);
      expect(map).toBe(mapMock);
    });

    it("should fallback to Leaflet if fetch config fails", async () => {
      mapboxglMock.Map.mockClear();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

      await mapManager.init();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox initialization failed, falling back to Leaflet:',
        'Failed to fetch config' // Match exact error string formatting
      );
      expect(leafletMock.map).toHaveBeenCalled();
    });

    it("should fallback to Leaflet if mapboxToken is missing", async () => {
      mapboxglMock.Map.mockClear();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({}) // No mapboxToken
      }));

      await mapManager.init();

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox token is missing. Please ensure MAPBOX_ACCESS_TOKEN is set as a Secret in the Cloudflare dashboard (Workers & Pages → your Worker → Settings → Variables and Secrets).'
      );
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Mapbox initialization failed, falling back to Leaflet:',
        'Mapbox token not available'
      );
      expect(leafletMock.map).toHaveBeenCalled();
    });

    it("should create mapbox zoom control", async () => {
      const mockContainer = createMockElement('map');
      mockContainer.appendChild = vi.fn();
      documentMock.getElementById.mockReturnValue(mockContainer);

      const mockZoomControl = createMockElement('zoomControl');
      mockZoomControl.appendChild = vi.fn();
      const mockZoomIn = createMockElement('zoomIn');
      mockZoomIn.setAttribute = vi.fn();
      mockZoomIn.addEventListener = vi.fn();
      const mockZoomOut = createMockElement('zoomOut');
      mockZoomOut.setAttribute = vi.fn();
      mockZoomOut.addEventListener = vi.fn();

      const originalCreateElement = document.createElement;
      document.createElement = vi.fn()
        .mockReturnValueOnce(mockZoomControl)
        .mockReturnValueOnce(mockZoomIn)
        .mockReturnValueOnce(mockZoomOut);

      // Need load event to resolve initMapbox
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
      });
      await mapManager.init();

      expect(mockContainer.appendChild).toHaveBeenCalledWith(mockZoomControl);
      expect(mockZoomControl.appendChild).toHaveBeenCalledWith(mockZoomIn);
      expect(mockZoomControl.appendChild).toHaveBeenCalledWith(mockZoomOut);

      // Trigger zoom clicks
      mockZoomIn.addEventListener.mock.calls.find(call => call[0] === 'click')[1]();
      expect(mapboxMapMock.zoomIn).toHaveBeenCalled();

      mockZoomOut.addEventListener.mock.calls.find(call => call[0] === 'click')[1]();
      expect(mapboxMapMock.zoomOut).toHaveBeenCalled();

      document.createElement = originalCreateElement;
    });

    it("should set Mapbox theme correctly", async () => {
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
      });
      mapboxMapMock.once.mockImplementation((event, callback) => {
        if (event === 'style.load') callback();
      });

      await mapManager.init();
      vi.clearAllMocks(); // clear initial calls

      // need isMapbox to be true
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;

      await mapManager.setTheme("dark");

      expect(mapboxMapMock.setStyle).toHaveBeenCalledWith(CONFIG.mapboxStyleDark);
    });

    it("should apply mapbox language and get language code correctly", async () => {
      const mockZoomIn = createMockElement('zoomIn');
      const mockZoomOut = createMockElement('zoomOut');
      const mockZoomControl = createMockElement('zoomControl');
      mockZoomControl.appendChild = vi.fn();
      mockZoomIn.setAttribute = vi.fn();
      mockZoomOut.setAttribute = vi.fn();
      mockZoomIn.addEventListener = vi.fn();
      mockZoomOut.addEventListener = vi.fn();

      const originalCreateElement = document.createElement;
      document.createElement = vi.fn()
        .mockReturnValueOnce(mockZoomControl)
        .mockReturnValueOnce(mockZoomIn)
        .mockReturnValueOnce(mockZoomOut);

      // Mock map style layers
      mapboxMapMock.getStyle.mockReturnValue({
        layers: [
          { id: 'layer1', type: 'symbol' },
          { id: 'layer2', type: 'line' }
        ]
      });
      mapboxMapMock.getLayoutProperty.mockReturnValue(['get', 'name']);

      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
      });

      await mapManager.init();

      // Test applyMapLanguage
      expect(mapboxMapMock.setLayoutProperty).toHaveBeenCalledWith(
        'layer1',
        'text-field',
        ['coalesce', ['get', 'name_en'], ['get', 'name']]
      );

      // Test getMapboxLanguageCode logic
      expect(mapManager.getMapboxLanguageCode('zh-CN')).toBe('zh-Hans');
      expect(mapManager.getMapboxLanguageCode('fr-CA')).toBe('fr');
      expect(mapManager.getMapboxLanguageCode('xx-YY')).toBe('en'); // fallback

      document.createElement = originalCreateElement;
    });

    it("should update view with setView for Mapbox", async () => {
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
      });

      // await mapManager.init();
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;

      const lat = 51.505;
      const lng = -0.09;
      const zoom = 13;

      mapboxMapMock.isStyleLoaded.mockReturnValue(true);
      mapManager.setView(lat, lng, zoom);

      expect(mapboxMapMock.flyTo).toHaveBeenCalledWith({
        center: [lng, lat],
        zoom: zoom - 1,
        essential: true
      });
    });

    it("flies at once while the style is loading, and again on idle if the fly was dropped", async () => {
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;
      mapboxMapMock.isStyleLoaded.mockReturnValue(false);

      const handlers = {};
      mapboxMapMock.once.mockImplementation((event, cb) => { handlers[event] = cb; });

      mapManager.setView(10, 20, 13);

      // Flown straight away: isStyleLoaded() is also false while radar tiles load
      expect(mapboxMapMock.flyTo).toHaveBeenCalledTimes(1);
      expect(mapboxMapMock.flyTo).toHaveBeenCalledWith({ center: [20, 10], zoom: 12, essential: true });
      expect(mapboxMapMock.once).toHaveBeenCalledWith('idle', expect.any(Function));

      // Mapbox dropped it (no movestart): the idle retry flies again
      handlers.idle();
      expect(mapboxMapMock.flyTo).toHaveBeenCalledTimes(2);
      expect(mapManager.pendingFly).toBeNull();
    });

    it("drops the idle retry once the map starts moving", async () => {
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;
      mapboxMapMock.isStyleLoaded.mockReturnValue(false);
      mapboxMapMock.once.mockImplementation(() => {});

      mapManager.setView(10, 20, 13);
      const { retry, moved } = mapManager.pendingFly;
      moved();

      expect(mapboxMapMock.off).toHaveBeenCalledWith('idle', retry);
      expect(mapManager.pendingFly).toBeNull();
    });

    it("only keeps the latest circuit's retry when switching quickly", async () => {
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;
      mapboxMapMock.isStyleLoaded.mockReturnValue(false);
      mapboxMapMock.once.mockImplementation(() => {});

      mapManager.setView(10, 20, 13);
      const first = mapManager.pendingFly.retry;
      mapManager.setView(30, 40, 13);

      expect(mapboxMapMock.off).toHaveBeenCalledWith('idle', first);
      expect(mapManager.pendingFly.retry).not.toBe(first);
      expect(mapboxMapMock.flyTo).toHaveBeenLastCalledWith({ center: [40, 30], zoom: 12, essential: true });
    });

    it("should handle language change event when isMapbox is true", () => {
      mapManager.isMapbox = true;
      vi.spyOn(mapManager, 'applyMapLanguage').mockImplementation(() => {});
      vi.spyOn(mapManager, 'getMapboxLanguageCode').mockReturnValue('en');
      mapManager.handleLanguageChange({ detail: { locale: 'en-US' } });
      expect(mapManager.getMapboxLanguageCode).toHaveBeenCalledWith('en-US');
      expect(mapManager.applyMapLanguage).toHaveBeenCalledWith('en');
    });

    it("should catch setLayoutProperty errors for slot-managed layers, log nothing, and continue processing remaining layers", async () => {
      mapboxMapMock.getStyle.mockReturnValue({
        layers: [
          { id: 'layer1', type: 'symbol' },
          { id: 'layer2', type: 'symbol' },
        ]
      });
      mapboxMapMock.getLayoutProperty.mockReturnValue(['get', 'name']);
      mapboxMapMock.setLayoutProperty.mockImplementation((layerId) => {
        if (layerId === 'layer1') {
          throw new Error('Error: Standard style slot-managed layer cannot be updated');
        }
      });
      mapManager.isMapbox = true;
      mapManager.map = mapboxMapMock;

      expect(() => {
        mapManager.applyMapLanguage('en');
      }).not.toThrow();

      expect(mapboxMapMock.setLayoutProperty).toHaveBeenCalledTimes(2);
      expect(mapboxMapMock.setLayoutProperty).toHaveBeenNthCalledWith(1, 'layer1', 'text-field', ['coalesce', ['get', 'name_en'], ['get', 'name']]);
      expect(mapboxMapMock.setLayoutProperty).toHaveBeenNthCalledWith(2, 'layer2', 'text-field', ['coalesce', ['get', 'name_en'], ['get', 'name']]);
      expect(consoleWarnSpy).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    });

    it("should log error if Mapbox runtime error occurs after load", async () => {
      const mockZoomIn = createMockElement('zoomIn');
      const mockZoomOut = createMockElement('zoomOut');
      const mockZoomControl = createMockElement('zoomControl');
      mockZoomControl.appendChild = vi.fn();
      mockZoomIn.setAttribute = vi.fn();
      mockZoomOut.setAttribute = vi.fn();
      mockZoomIn.addEventListener = vi.fn();
      mockZoomOut.addEventListener = vi.fn();

      const originalCreateElement = document.createElement;
      document.createElement = vi.fn()
        .mockReturnValueOnce(mockZoomControl)
        .mockReturnValueOnce(mockZoomIn)
        .mockReturnValueOnce(mockZoomOut);

      let errorCallback;
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === 'load') callback();
        if (event === 'error') errorCallback = callback;
      });

      await mapManager.init();

      // Trigger error after load
      if(errorCallback) {
        errorCallback({ error: { message: 'Runtime error' } });
      } else {
        throw new Error("errorCallback not set");
      }

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "Mapbox runtime error:",
        { error: { message: 'Runtime error' } }
      );

      document.createElement = originalCreateElement;
    });
  });
});



describe("MapManager coverage test", () => {
    let mapManager;
    let mapboxMapMock;

    beforeEach(() => {
        mapboxMapMock = {
            getStyle: vi.fn(),
            getLayoutProperty: vi.fn(),
            setLayoutProperty: vi.fn(),
            on: vi.fn(),
        };
        mapManager = new MapManager();
        mapManager.isMapbox = true;
        mapManager.map = mapboxMapMock;
    });

    it('should ignore layers without text-field property', () => {
        mapboxMapMock.getStyle.mockReturnValue({
            layers: [{ id: 'layer1', type: 'symbol' }]
        });
        mapboxMapMock.getLayoutProperty.mockReturnValue(undefined);

        mapManager.applyMapLanguage('fr');

        expect(mapboxMapMock.setLayoutProperty).not.toHaveBeenCalled();
    });

    it('should ignore layers without name field in text-field expression', () => {
        mapboxMapMock.getStyle.mockReturnValue({
            layers: [{ id: 'layer1', type: 'symbol' }]
        });
        mapboxMapMock.getLayoutProperty.mockReturnValue(['get', 'highway']); // No "name" or 'name'

        mapManager.applyMapLanguage('fr');

        expect(mapboxMapMock.setLayoutProperty).not.toHaveBeenCalled();
    });

    it('should ignore layers that are not symbol type', () => {
        mapboxMapMock.getStyle.mockReturnValue({
            layers: [{ id: 'layer1', type: 'fill' }]
        });

        mapManager.applyMapLanguage('fr');

        expect(mapboxMapMock.setLayoutProperty).not.toHaveBeenCalled();
    });

  describe("on-demand map libraries", () => {
    beforeEach(() => {
      loadScript.mockReset().mockResolvedValue();
      loadStylesheet.mockReset().mockResolvedValue();
      mapboxglMock.Map.mockClear();
    });

    afterEach(() => {
      vi.stubGlobal("mapboxgl", mapboxglMock);
      vi.stubGlobal("L", leafletMock);
      mapboxMapMock.on.mockReset();
    });

    it("downloads Mapbox GL JS only once there is a token", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ mapboxToken: "t" }) }));
      vi.stubGlobal("mapboxgl", undefined);
      loadScript.mockImplementation(async (src) => {
        if (src === MAPBOX_JS) globalThis.mapboxgl = mapboxglMock;
      });
      // Fail the style load so the test needn't build the zoom control DOM
      mapboxMapMock.on.mockImplementation((event, callback) => {
        if (event === "error") callback({ error: { message: "offline" } });
      });

      await mapManager.init();
      expect(loadScript).toHaveBeenCalledWith(MAPBOX_JS);
      // The style load fails in this test, so the fallback then adds Leaflet's
      expect(loadStylesheet).toHaveBeenNthCalledWith(1, MAPBOX_CSS);
      expect(mapboxglMock.Map).toHaveBeenCalled();
    });

    it("downloads Leaflet, with its integrity hash, only when falling back", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) }));
      vi.stubGlobal("L", undefined);
      loadScript.mockImplementation(async (src) => {
        if (src === LEAFLET_JS) globalThis.L = leafletMock;
      });

      const map = await mapManager.init();
      expect(loadScript).toHaveBeenCalledTimes(1);
      expect(loadScript).toHaveBeenCalledWith(LEAFLET_JS, { integrity: LEAFLET_JS_INTEGRITY });
      expect(loadStylesheet).toHaveBeenCalledTimes(1);
      expect(loadStylesheet).toHaveBeenCalledWith(LEAFLET_CSS, { integrity: LEAFLET_CSS_INTEGRITY });
      expect(map).toBe(mapMock);
    });

    it("downloads nothing when the libraries are already on the page", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
      await mapManager.init();
      expect(loadScript).not.toHaveBeenCalled();
    });
  });
});

describe("MapManager WebGL context loss", () => {
  let mapManager;
  let handlers;
  let session;
  let gl;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    handlers = {};
    mapboxMapMock.on.mockImplementation((event, cb) => { handlers[event] = cb; });
    session = {};
    vi.stubGlobal("sessionStorage", {
      getItem: (k) => session[k] ?? null,
      setItem: (k, v) => { session[k] = v; },
    });
    documentMock.visibilityState = "visible";
    gl = {
      lost: false,
      alpha: 255,
      FRAMEBUFFER_BINDING: 1,
      drawingBufferWidth: 100,
      drawingBufferHeight: 200,
      isContextLost: vi.fn(() => gl.lost),
      getParameter: vi.fn(() => null),
      readPixels: vi.fn((x, y, w, h, format, type, pixel) => { pixel[3] = gl.alpha; }),
    };
    mapboxMapMock.getCanvas = vi.fn(() => ({ getContext: vi.fn(() => gl) }));
    mapboxMapMock.style = { _loaded: true };
    mapboxMapMock.triggerRepaint = vi.fn(() => handlers.render?.());
    mapboxMapMock.off.mockImplementation((event, cb) => { if (handlers[event] === cb) delete handlers[event]; });
    mapManager = new MapManager();
    mapManager.isMapbox = true;
    mapManager.map = mapboxMapMock;
    mapManager.reloadPage = vi.fn();
    mapManager.onContextRestored = vi.fn();
    mapManager.watchContextLoss();
  });

  afterEach(() => {
    mapManager.clearContextCheck();
    delete documentMock.visibilityState;
    delete mapboxMapMock.getCanvas;
    delete mapboxMapMock.style;
    delete mapboxMapMock.triggerRepaint;
    mapboxMapMock.off.mockReset();
    vi.useRealTimers();
  });

  describe("when the page is seen again without a context-loss event (Firefox for Android)", () => {
    const reopen = () => {
      mapManager.handleVisibilityChange();
      vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    };

    it("leaves a map that still draws alone", () => {
      reopen();
      expect(gl.readPixels).toHaveBeenCalledWith(50, 100, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, expect.any(Uint8Array));
      expect(mapManager.onContextRestored).not.toHaveBeenCalled();
      expect(mapManager.reloadPage).not.toHaveBeenCalled();
      expect(handlers.render).toBeUndefined();
    });

    it("reloads when the context was lost silently", () => {
      gl.lost = true;
      reopen();
      expect(mapManager.reloadPage).toHaveBeenCalledTimes(1);
    });

    it("rebuilds a blank map, then reloads if it stays blank", () => {
      gl.alpha = 0;
      reopen();
      expect(mapManager.onContextRestored).toHaveBeenCalledTimes(1);
      expect(mapManager.reloadPage).not.toHaveBeenCalled();

      vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
      expect(mapManager.onContextRestored).toHaveBeenCalledTimes(1);
      expect(mapManager.reloadPage).toHaveBeenCalledTimes(1);
    });

    it("stops once the rebuilt map draws", () => {
      gl.alpha = 0;
      reopen();
      gl.alpha = 255;
      vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS * 2);
      expect(mapManager.onContextRestored).toHaveBeenCalledTimes(1);
      expect(mapManager.reloadPage).not.toHaveBeenCalled();
    });

    it("waits for the style before judging a frame", () => {
      gl.alpha = 0;
      mapboxMapMock.style._loaded = false;
      reopen();
      expect(gl.readPixels).not.toHaveBeenCalled();
      mapboxMapMock.style._loaded = true;
      handlers.render();
      expect(mapManager.onContextRestored).toHaveBeenCalledTimes(1);
    });

    it("can't judge a frame drawn to another framebuffer", () => {
      gl.alpha = 0;
      gl.getParameter.mockReturnValue({});
      reopen();
      expect(gl.readPixels).not.toHaveBeenCalled();
      expect(mapManager.onContextRestored).not.toHaveBeenCalled();
    });

    it("skips the check if the page is hidden again first", () => {
      gl.lost = true;
      mapManager.handleVisibilityChange();
      documentMock.visibilityState = "hidden";
      mapManager.handleVisibilityChange();
      vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
      expect(gl.isContextLost).not.toHaveBeenCalled();
      expect(mapManager.reloadPage).not.toHaveBeenCalled();
    });
  });

  it("rebuilds the map when the browser gives the context back", () => {
    handlers.webglcontextlost();
    handlers.webglcontextrestored();
    expect(mapManager.onContextRestored).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS * 2);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();
  });

  it("reloads the page if the context isn't restored while it is visible", () => {
    handlers.webglcontextlost();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).toHaveBeenCalledTimes(1);
  });

  it("waits until a background page is seen again", () => {
    documentMock.visibilityState = "hidden";
    handlers.webglcontextlost();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS * 10);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();

    // Reopened: Android doesn't always give the context back
    documentMock.visibilityState = "visible";
    mapManager.handleVisibilityChange();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).toHaveBeenCalledTimes(1);
  });

  it("does nothing on visibility changes while the context is fine", () => {
    mapManager.handleVisibilityChange();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();
  });

  it("reloads at most once a minute", () => {
    session.mapContextReloadAt = String(Date.now() - 1000);
    handlers.webglcontextlost();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();
  });

  it("doesn't reload without session storage (no loop guard)", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); } });
    handlers.webglcontextlost();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();
  });

  it("rebuilds an unchanged style instead of diffing it away", async () => {
    mapboxMapMock.once.mockImplementation((event, cb) => { if (event === "style.load") cb(); });
    await mapManager.setTheme("dark", { rebuild: true });
    expect(mapboxMapMock.setStyle).toHaveBeenCalledWith(CONFIG.mapboxStyleDark, { diff: false });
  });

  it("stops watching on destroy", () => {
    handlers.webglcontextlost();
    mapManager.destroy();
    vi.advanceTimersByTime(CONTEXT_RESTORE_WAIT_MS);
    expect(mapManager.reloadPage).not.toHaveBeenCalled();
    expect(documentMock.removeEventListener).toHaveBeenCalledWith("visibilitychange", mapManager.handleVisibilityChange);
  });
});
