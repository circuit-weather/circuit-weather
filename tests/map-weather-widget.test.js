import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Leaflet (L)
const mapMock = {
    // Add any map methods if needed
};

// Mock DOM Element
const createMockElement = (tag, className) => {
    const el = {
        tagName: tag.toUpperCase(),
        className: className || '',
        innerHTML: '',
        textContent: '',
        children: [],
        style: {},
        querySelector: vi.fn((selector) => {
            // Simple mock: return a dummy element that can hold textContent
            return {
                textContent: '',
                style: {},
                classList: {
                    add: vi.fn(),
                    remove: vi.fn(),
                    toggle: vi.fn()
                }
            };
        }),
        setAttribute: vi.fn(),
        getAttribute: vi.fn(),
        addEventListener: vi.fn(),
        classList: {
            add: vi.fn(),
            remove: vi.fn()
        },
        appendChild: vi.fn((child) => {
            el.children.push(child);
            return child;
        }),
        removeChild: vi.fn((child) => {
            const idx = el.children.indexOf(child);
            if (idx !== -1) el.children.splice(idx, 1);
            return child;
        }),
        cloneNode: vi.fn((deep) => createMockElement(tag, className)),
        parentNode: {
            removeChild: vi.fn()
        }
    };
    return el;
};

// Mock Document
vi.stubGlobal('document', {
    createElement: vi.fn((tag) => createMockElement(tag, '')),
    createElementNS: vi.fn((ns, tag) => createMockElement(tag, '')),
    getElementById: vi.fn((id) => createMockElement(id, '')),
});

// Mock DOMParser
class MockDOMParser {
    parseFromString(str, type) {
        return {
            documentElement: {
                childNodes: [
                    { nodeType: 1, cloneNode: vi.fn(() => createMockElement('path', '')) },
                    { nodeType: 3 } // Non-element node to test branch logic
                ]
            }
        };
    }
}
vi.stubGlobal('DOMParser', MockDOMParser);

// Setup global mocks
vi.stubGlobal('L', {
    Control: {
        extend: (proto) => {
            // Return a class that mimics L.Control behavior + the prototype methods
            return class MockControl {
                constructor(options) {
                    this.options = options || {};
                    // Copy prototype methods to instance
                    Object.assign(this, proto);
                }
                addTo(map) {
                    this.onAdd(map);
                    return this;
                }
                remove() {
                    this.onRemove(this.map);
                }
            };
        }
    },
    DomUtil: {
        create: vi.fn((tag, className) => createMockElement(tag, className))
    }
});

// Import the module under test
const { MapWeatherWidget } = await import('../public/src/map/MapWeatherWidget.js');

describe('MapWeatherWidget', () => {
    let widget;

    beforeEach(() => {
        vi.clearAllMocks();
        widget = new MapWeatherWidget();
        // Manually trigger onAdd as if added to map
        widget.onAdd(mapMock);
    });

    it('should initialize with correct DOM structure', () => {
        expect(document.createElement).toHaveBeenCalledWith('section');
        expect(widget._div).toBeDefined();
        expect(widget._div.setAttribute).toHaveBeenCalledWith('data-i18n-attr', 'aria-label:weather.currentCircuitWeather');

        // Check that querySelectors were used on our _div to get UI elements
        expect(widget._div.querySelector).toHaveBeenCalledWith('.temp-value');
        expect(widget._div.querySelector).toHaveBeenCalledWith('.rain-value');
        expect(widget._div.querySelector).toHaveBeenCalledWith('.humid-value');
        expect(widget._div.querySelector).toHaveBeenCalledWith('.wind-value');

        // Verify UI cache was created
        expect(widget._ui).toBeDefined();
        expect(widget._ui.temp).toBeDefined();
        expect(widget._ui.rain).toBeDefined();
        expect(widget._ui.humid).toBeDefined();
        expect(widget._ui.wind).toBeDefined();
    });

    it('keeps the metric list a valid <dl>: plain <div> wrappers holding a <dt> and a <dd>', () => {
        // A <div> inside a <dl> may not carry a role or an aria-label, or the
        // list stops being read as term/value pairs (axe: definition-list, dlitem).
        const dl = widget._div.children.find((c) => c.tagName === 'DL');
        expect(dl).toBeDefined();
        expect(dl.children).toHaveLength(4);
        for (const wrapper of dl.children) {
            expect(wrapper.tagName).toBe('DIV');
            expect(wrapper.children.map((c) => c.tagName)).toEqual(['DT', 'DD']);
            const attrs = wrapper.setAttribute.mock.calls.map(([name]) => name);
            expect(attrs).not.toContain('role');
            expect(attrs).not.toContain('aria-label');
        }
    });

    it('should update with valid weather data', () => {
        const weatherData = {
            current: {
                temperature_2m: 25.4,
                precipitation_probability: 10,
                relative_humidity_2m: 65,
                wind_speed_10m: 15.2
            },
            units: {
                temperature_2m: '°C',
                wind_speed_10m: 'km/h'
            }
        };

        widget.update(weatherData);

        expect(widget._ui.temp.textContent).toBe('25°C');
        expect(widget._ui.rain.textContent).toBe('10%');
        expect(widget._ui.humid.textContent).toBe('65%');
        expect(widget._ui.wind.textContent).toBe('15 km/h');
    });

    it('should handle missing/null weather data gracefully', () => {
        // Set some initial values
        widget._ui.temp.textContent = '25°C';

        // Update with null
        widget.update(null);

        expect(widget._ui.temp.textContent).toBe('--');
        expect(widget._ui.rain.textContent).toBe('--%');
        expect(widget._ui.humid.textContent).toBe('--%');
        expect(widget._ui.wind.textContent).toBe('--');
    });

    it('should handle missing current weather object', () => {
        widget.update({});

        expect(widget._ui.temp.textContent).toBe('--');
        expect(widget._ui.rain.textContent).toBe('--%');
    });

    it('should return early if _div or _ui is missing', () => {
        widget._div = null;
        expect(() => widget.update({})).not.toThrow();

        widget._div = document.createElement('div');
        widget._ui = null;
        expect(() => widget.update({})).not.toThrow();
    });

    it('should default missing metric values to 0', () => {
        const partialData = {
            current: {
                temperature_2m: 20,
                wind_speed_10m: 10
                // Missing precipitation and humidity
            },
            units: {
                temperature_2m: '°C',
                wind_speed_10m: 'km/h'
            }
        };

        widget.update(partialData);

        // Code uses || 0 for precipitation and humidity
        expect(widget._ui.rain.textContent).toBe('0%');
        expect(widget._ui.humid.textContent).toBe('0%');
        expect(widget._ui.temp.textContent).toBe('20°C');
    });

    it('should render wind direction text and rotate the arrow', () => {
        widget.update({
            current: { temperature_2m: 20, wind_speed_10m: 12, wind_direction_10m: 90 },
            units: { temperature_2m: '°C', wind_speed_10m: 'km/h' }
        });

        // 90° (E), arrow rotates 90 + 180 = 270deg to point where wind blows toward
        expect(widget._ui.windDirText.textContent).toBe('E');
        expect(widget._ui.windArrow.style.transform).toBe('rotate(270deg)');
        expect(widget._ui.windArrow.style.visibility).toBe('');
    });

    it('should clear wind direction when bearing is missing', () => {
        widget.update({
            current: { temperature_2m: 20, wind_speed_10m: 12 },
            units: { temperature_2m: '°C', wind_speed_10m: 'km/h' }
        });

        expect(widget._ui.windDirText.textContent).toBe('');
        expect(widget._ui.windArrow.style.visibility).toBe('hidden');
    });

    it('should clear wind direction on null weather', () => {
        widget._ui.windDirText.textContent = 'NE';
        widget.update(null);

        expect(widget._ui.windDirText.textContent).toBe('');
        expect(widget._ui.windArrow.style.visibility).toBe('hidden');
    });

    it('should clean up references on remove', () => {
        // Mock a parent node
        widget._div.parentNode = {
            removeChild: vi.fn()
        };
        widget.onRemove(mapMock);
        expect(widget._div.parentNode.removeChild).toHaveBeenCalledWith(widget._div);
    });

    it('should not throw if update called before onAdd (no UI)', () => {
        const uninitializedWidget = new MapWeatherWidget();
        // Should return early and not throw
        expect(() => uninitializedWidget.update(null)).not.toThrow();
    });

    it('should return top-right for Mapbox default position', () => {
        expect(widget.getDefaultPosition()).toBe('top-right');
    });

    it('should not throw if update called after onRemove', () => {
        widget.onRemove(mapMock);
        // Should return early
        expect(() => widget.update({})).not.toThrow();
    });
});
