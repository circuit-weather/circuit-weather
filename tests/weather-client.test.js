import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config before importing WeatherClient
vi.mock('../public/src/config.js', () => ({
    CONFIG: {
        weatherApi: 'https://api.open-meteo.com/v1/forecast',
        SESSION_FORECAST_REFRESH_INTERVAL_MS: 900000,
        ONE_MINUTE_MS: 60000,
        TILE_LOAD_TIMEOUT_MS: 3000,
        MIN_POLL_DELAY_MS: 30000,
        WEATHER_CACHE_MAX_ENTRIES: 50,
        WEATHER_FETCH_TIMEOUT_MS: 5000,
        WEATHER_RETRY_DELAY_MS: 1000,
        WEATHER_RETRY_TIMEOUT_MS: 10000,
        WIND_FIELD_GRID: 3,
        WIND_FIELD_RADIUS_KM: 50
    }
}));

import { WeatherClient } from '../public/src/api/WeatherClient.js';
import { CONFIG } from '../public/src/config.js';

describe('WeatherClient', () => {
    let client;

    beforeEach(() => {
        client = new WeatherClient();
    });

    describe('filterHourly', () => {
        // Session at Unix 10800 (03:00 on 1 Jan 1970); without an end, 3 hours long
        const sessionTime = new Date(10800 * 1000);

        const makeHourly = (startTs, count) => {
            const times = [];
            const temps = [];
            const humids = [];
            const precips = [];
            const winds = [];
            const windDirs = [];
            const codes = [];

            for (let i = 0; i < count; i++) {
                times.push(startTs + i * 3600);
                temps.push(20 + i);
                humids.push(50 + i);
                precips.push(i * 10);
                winds.push(5 + i);
                windDirs.push(i * 45);
                codes.push(i);
            }

            return {
                time: times,
                temperature_2m: temps,
                relative_humidity_2m: humids,
                precipitation_probability: precips,
                wind_speed_10m: winds,
                wind_direction_10m: windDirs,
                weather_code: codes,
            };
        };

        it('covers the hour before the start, then the session\'s hours to its end', () => {
            // Hours 00:00-08:00; a 3 h session from 03:00: the 02:00 lead-in, then 03:00, 04:00, 05:00
            const hourly = makeHourly(0, 9);
            expect(client.filterHourly(hourly, sessionTime).map(h => h.time)).toEqual([7200, 10800, 14400, 18000]);

            // A 1 h session from 03:30 to 04:30: lead-in 02:00, then the 03:00 and 04:00 hours it overlaps
            expect(client.filterHourly(hourly, new Date(12600 * 1000), 12600 * 1000 + 3600000).map(h => h.time))
                .toEqual([7200, 10800, 14400]);
        });

        it('drops the lead-in hour once it is over', () => {
            const hourly = makeHourly(0, 9);
            // At 02:40 the 02:00-03:00 lead-in is still to come in part
            expect(client.filterHourly(hourly, sessionTime, undefined, (2 * 3600 + 2400) * 1000)[0].time).toBe(7200);
            // At 03:05 it is over
            expect(client.filterHourly(hourly, sessionTime, undefined, (3 * 3600 + 300) * 1000)[0].time).toBe(10800);
        });

        it('runs as long as the session\'s assumed length, however long', () => {
            // A 25-hour endurance race from 03:00
            const hourly = makeHourly(0, 40);
            const result = client.filterHourly(hourly, sessionTime, (10800 + 25 * 3600) * 1000);
            expect(result).toHaveLength(26); // the lead-in hour, then 25
            expect(result[0].time).toBe(7200);
            expect(result.at(-1).time).toBe(10800 + 24 * 3600);
        });

        it('drops hours already over once the session is under way', () => {
            const hourly = makeHourly(0, 9);
            // At 04:20 the 04:00-05:00 hour is still running; 03:00-04:00 is over
            const result = client.filterHourly(hourly, sessionTime, undefined, (4 * 3600 + 1200) * 1000);
            expect(result.map(h => h.time)).toEqual([14400, 18000]);
            // After the session, nothing
            expect(client.filterHourly(hourly, sessionTime, undefined, 6 * 3600 * 1000)).toEqual([]);
        });

        it('returns empty array when times array is empty', () => {
            const hourly = { time: [], temperature_2m: [] };
            const result = client.filterHourly(hourly, sessionTime);
            expect(result).toEqual([]);
        });

        it('returns empty array when times is undefined', () => {
            const hourly = {};
            const result = client.filterHourly(hourly, sessionTime);
            expect(result).toEqual([]);
        });

        it('maps fields correctly in output objects', () => {
            // Single data point inside the window
            const hourly = makeHourly(10800, 1);
            const result = client.filterHourly(hourly, sessionTime);

            expect(result).toHaveLength(1);
            expect(result[0]).toEqual({
                time: 10800,
                temp: 20,
                humidity: 50,
                // No later value to say how wet this hour is
                precipProb: null,
                windSpeed: 5,
                windDir: 0,
                code: 0,
            });
        });

        it('gives each row the chance of rain in the hour that starts at it', () => {
            // Open-Meteo stamps precipitation_probability with the end of the hour it
            // covers: the value at 11:00 (10) is the chance between 10:00 and 11:00
            const hourly = makeHourly(10800, 3); // precips 0, 10, 20 at 03:00, 04:00, 05:00
            const result = client.filterHourly(hourly, sessionTime);
            expect(result.map(h => [h.time, h.temp, h.precipProb])).toEqual([
                [10800, 20, 10],
                [14400, 21, 20],
                [18000, 22, null],
            ]);
        });

        it('handles missing humidity gracefully', () => {
            const hourly = {
                time: [10800],
                temperature_2m: [25],
                relative_humidity_2m: null,
                precipitation_probability: [10],
                wind_speed_10m: [5],
                wind_direction_10m: [90],
                weather_code: [0],
            };
            const result = client.filterHourly(hourly, sessionTime);
            expect(result[0].humidity).toBeNull();
        });
    });

    describe('getWeatherDescription', () => {
        const cases = [
            [0, 'Clear sky'],
            [1, 'Partly cloudy'],
            [3, 'Partly cloudy'],
            [4, 'Fog'],
            [48, 'Fog'],
            [49, 'Drizzle'],
            [55, 'Drizzle'],
            [56, 'Rain'],
            [67, 'Rain'],
            [68, 'Snow grains'],
            [77, 'Snow grains'],
            [78, 'Rain showers'],
            [82, 'Rain showers'],
            [83, 'Snow showers'],
            [86, 'Snow showers'],
            [87, 'Thunderstorm'],
            [99, 'Thunderstorm'],
            [100, 'Unknown'],
        ];

        cases.forEach(([code, expected]) => {
            it(`returns '${expected}' for WMO code ${code}`, () => {
                expect(client.getWeatherDescription(code)).toBe(expected);
            });
        });
    });

    describe('getAccessibleRelativeTime', () => {
        const sessionTime = new Date('2023-03-05T14:00:00Z');
        const sessionTs = sessionTime.getTime() / 1000;

        it('returns "Session start" within 30 minutes of session', () => {
            expect(client.getAccessibleRelativeTime(sessionTs, sessionTime)).toBe('Session start');
            // 29 minutes before
            expect(client.getAccessibleRelativeTime(sessionTs - 29 * 60, sessionTime)).toBe('Session start');
        });

        it('returns singular "hour" for exactly 1 hour before', () => {
            expect(client.getAccessibleRelativeTime(sessionTs - 3600, sessionTime)).toBe('1 hour before session');
        });

        it('returns plural "hours" for multiple hours before', () => {
            expect(client.getAccessibleRelativeTime(sessionTs - 7200, sessionTime)).toBe('2 hours before session');
        });

        it('returns singular "hour" for exactly 1 hour after', () => {
            expect(client.getAccessibleRelativeTime(sessionTs + 3600, sessionTime)).toBe('1 hour after session');
        });

        it('returns plural "hours" for multiple hours after', () => {
            expect(client.getAccessibleRelativeTime(sessionTs + 10800, sessionTime)).toBe('3 hours after session');
        });
    });

    describe('getForecast', () => {
        let mockFetch;

        beforeEach(() => {
            mockFetch = vi.fn();
            vi.stubGlobal('fetch', mockFetch);
            vi.useFakeTimers();
            vi.setSystemTime(1700000000000); // Fixed "now"
        });

        afterEach(() => {
            vi.useRealTimers();
            vi.restoreAllMocks();
        });

        const makeMockResponse = (hourly, current = {}) => ({
            ok: true,
            json: () => Promise.resolve({
                hourly,
                current,
                current_units: { temperature_2m: '°C', wind_speed_10m: 'km/h' },
            }),
        });

        it('reports a finished session without fetching', async () => {
            const start = new Date(Date.now() - 3 * 60 * 60 * 1000);
            const result = await client.getForecast(0, 0, start, new Date(Date.now() - 1000));
            expect(result).toEqual({ available: false, reason: 'ended' });
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it('returns too_far when session is more than 16 days away', async () => {
            const futureSession = new Date(Date.now() + 17 * 24 * 60 * 60 * 1000);
            const result = await client.getForecast(0, 0, futureSession);

            expect(result.available).toBe(false);
            expect(result.reason).toBe('too_far');
            expect(result.availableFrom).toBeInstanceOf(Date);
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it('fetches forecast and returns available data', async () => {
            // Session 1 day from now (well within range)
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            const sessionTs = Math.floor(sessionTime.getTime() / 1000);

            const hourly = {
                time: [sessionTs],
                temperature_2m: [22],
                relative_humidity_2m: [55],
                precipitation_probability: [10],
                wind_speed_10m: [8],
                wind_direction_10m: [180],
                weather_code: [1],
            };

            mockFetch.mockResolvedValueOnce(makeMockResponse(hourly, { temperature_2m: 21 }));

            const result = await client.getForecast(50.123456, 14.987654, sessionTime);

            expect(result.available).toBe(true);
            expect(result.hourly).toHaveLength(1);
            expect(result.current).toEqual({ temperature_2m: 21 });
            expect(mockFetch).toHaveBeenCalledOnce();
        });

        it('rounds coordinates to 2 decimal places in fetch URL', async () => {
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            const sessionTs = Math.floor(sessionTime.getTime() / 1000);

            const hourly = {
                time: [sessionTs],
                temperature_2m: [22],
                relative_humidity_2m: [55],
                precipitation_probability: [10],
                wind_speed_10m: [8],
                wind_direction_10m: [180],
                weather_code: [1],
            };

            mockFetch.mockResolvedValueOnce(makeMockResponse(hourly));

            await client.getForecast(50.123456, 14.987654, sessionTime);

            const calledUrl = mockFetch.mock.calls[0][0];
            expect(calledUrl).toContain('latitude=50.12');
            expect(calledUrl).toContain('longitude=14.99');
        });

        it('uses cache on second call with same coordinates', async () => {
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            const sessionTs = Math.floor(sessionTime.getTime() / 1000);

            const hourly = {
                time: [sessionTs],
                temperature_2m: [22],
                relative_humidity_2m: [55],
                precipitation_probability: [10],
                wind_speed_10m: [8],
                wind_direction_10m: [180],
                weather_code: [1],
            };

            mockFetch.mockResolvedValueOnce(makeMockResponse(hourly));

            // First call — fetches
            await client.getForecast(50.12, 14.99, sessionTime);
            expect(mockFetch).toHaveBeenCalledOnce();

            // Second call — should use cache, no new fetch
            const result = await client.getForecast(50.12, 14.99, sessionTime);
            expect(mockFetch).toHaveBeenCalledOnce(); // Still only 1 call
            expect(result.available).toBe(true);
        });

        describe('sharing one request between cache keys', () => {
            const hourlyAround = (sessionTime) => {
                const start = Math.floor(sessionTime.getTime() / 3600000) * 3600 - 3600;
                const time = Array.from({ length: 8 }, (_, i) => start + i * 3600);
                const fill = (value) => time.map(() => value);
                return {
                    time,
                    temperature_2m: fill(20),
                    relative_humidity_2m: fill(50),
                    precipitation_probability: fill(10),
                    wind_speed_10m: fill(5),
                    wind_direction_10m: fill(90),
                    weather_code: fill(1),
                };
            };

            it('sends one request for live weather and a session at the same circuit', async () => {
                const now = new Date(Date.now());
                const sessionTime = new Date(Date.now() + 3 * 3600000);
                mockFetch.mockResolvedValue(makeMockResponse(hourlyAround(now), { temperature_2m: 21 }));

                const [live, session] = await Promise.all([
                    client.getForecast(50.12, 14.99, now),
                    client.getForecast(50.12, 14.99, sessionTime),
                ]);

                expect(mockFetch).toHaveBeenCalledOnce();
                expect(live.available).toBe(true);
                expect(session.available).toBe(true);
                expect(live.current).toEqual({ temperature_2m: 21 });
                // Each call still filters the hours for its own time
                expect(live.hourly[0].time).toBeLessThan(session.hourly[0].time);
            });

            it('fetches again once the shared request is a minute old', async () => {
                const sessionTime = new Date(Date.now() + 3600000);
                mockFetch.mockResolvedValue(makeMockResponse(hourlyAround(sessionTime)));

                await client.getForecast(50.12, 14.99, sessionTime);
                vi.advanceTimersByTime(59999);
                await client.getForecast(50.12, 14.99, new Date(sessionTime.getTime() + 60000));
                expect(mockFetch).toHaveBeenCalledOnce();

                vi.advanceTimersByTime(1);
                await client.getForecast(50.12, 14.99, new Date(sessionTime.getTime() + 120000));
                expect(mockFetch).toHaveBeenCalledTimes(2);
            });

            it('does not share requests for different coordinates', async () => {
                const sessionTime = new Date(Date.now() + 3600000);
                mockFetch.mockResolvedValue(makeMockResponse(hourlyAround(sessionTime)));

                await client.getForecast(50.12, 14.99, sessionTime);
                await client.getForecast(26.03, 50.51, sessionTime);
                expect(mockFetch).toHaveBeenCalledTimes(2);
            });

            it('does not share a failed request with later calls', async () => {
                vi.spyOn(console, 'error').mockImplementation(() => {});
                const sessionTime = new Date(Date.now() + 3600000);
                mockFetch.mockResolvedValueOnce({ ok: false, status: 500 });
                mockFetch.mockResolvedValueOnce(makeMockResponse(hourlyAround(sessionTime)));

                const failed = await client.getForecast(50.12, 14.99, sessionTime);
                expect(failed.available).toBe(false);

                const retried = await client.getForecast(50.12, 14.99, sessionTime);
                expect(retried.available).toBe(true);
                expect(mockFetch).toHaveBeenCalledTimes(2);
            });
        });

        it('returns error result when fetch fails', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockRejectedValue(new Error('Network error'));

            // Both the first attempt and the retry fail
            const pending = client.getForecast(0, 0, sessionTime);
            await vi.advanceTimersByTimeAsync(CONFIG.WEATHER_RETRY_DELAY_MS);
            const result = await pending;

            expect(result.available).toBe(false);
            expect(result.reason).toBe('error');
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('returns error result when response is not ok', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            mockFetch.mockResolvedValueOnce({ ok: false, status: 500 });

            const result = await client.getForecast(0, 0, sessionTime);

            expect(result.available).toBe(false);
            expect(result.reason).toBe('error');
            expect(errorSpy).toHaveBeenCalled();
            errorSpy.mockRestore();
        });

        it('returns error result when response json parsing throws', async () => {
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.reject(new SyntaxError('Invalid JSON'))
            });

            const result = await client.getForecast(0, 0, sessionTime);

            expect(result.available).toBe(false);
            expect(result.reason).toBe('error');
            expect(errorSpy).toHaveBeenCalledWith('Weather fetch failed:', expect.any(SyntaxError));
            errorSpy.mockRestore();
        });

        describe('retrying slow requests', () => {
            const sessionTime = () => new Date(Date.now() + 2 * 60 * 60 * 1000);
            const timeout = () => Object.assign(new Error('signal timed out'), { name: 'TimeoutError' });
            const hourly = () => {
                const start = Math.floor(Date.now() / 3600000) * 3600;
                const time = Array.from({ length: 6 }, (_, i) => start + i * 3600);
                return { time, temperature_2m: time.map(() => 20), relative_humidity_2m: time.map(() => 50),
                    precipitation_probability: time.map(() => 70), wind_speed_10m: time.map(() => 5),
                    wind_direction_10m: time.map(() => 90), weather_code: time.map(() => 61) };
            };

            beforeEach(() => {
                vi.spyOn(console, 'warn').mockImplementation(() => {});
                vi.spyOn(console, 'error').mockImplementation(() => {});
                vi.spyOn(AbortSignal, 'timeout');
            });

            it('retries once after a timeout, with longer to finish', async () => {
                mockFetch.mockRejectedValueOnce(timeout()).mockResolvedValueOnce(makeMockResponse(hourly()));

                const pending = client.getForecast(1, 1, sessionTime());
                await vi.advanceTimersByTimeAsync(CONFIG.WEATHER_RETRY_DELAY_MS);
                const result = await pending;

                expect(result.available).toBe(true);
                expect(mockFetch).toHaveBeenCalledTimes(2);
                expect(mockFetch.mock.calls[1][0]).toBe(mockFetch.mock.calls[0][0]);
                expect(AbortSignal.timeout.mock.calls).toEqual([[CONFIG.WEATHER_FETCH_TIMEOUT_MS], [CONFIG.WEATHER_RETRY_TIMEOUT_MS]]);
                expect(console.warn).toHaveBeenCalledWith('Weather fetch failed, retrying:', 'TimeoutError');
            });

            it('retries a network failure, and gives up after the second attempt', async () => {
                mockFetch.mockRejectedValue(new TypeError('Failed to fetch'));

                const pending = client.getForecast(2, 2, sessionTime());
                await vi.advanceTimersByTimeAsync(CONFIG.WEATHER_RETRY_DELAY_MS);
                const result = await pending;

                expect(result).toEqual({ available: false, reason: 'error' });
                expect(mockFetch).toHaveBeenCalledTimes(2);
            });

            it('does not retry HTTP errors such as rate limiting', async () => {
                mockFetch.mockResolvedValue({ ok: false, status: 429 });

                const result = await client.getForecast(3, 3, sessionTime());

                expect(result.reason).toBe('error');
                expect(mockFetch).toHaveBeenCalledTimes(1);
                expect(console.warn).not.toHaveBeenCalled();
            });
        });

        it('returns too_far when hourly data is empty after filtering', async () => {
            const sessionTime = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);

            // Return data that won't match the session window
            const hourly = {
                time: [0], // Way in the past, won't match
                temperature_2m: [22],
                relative_humidity_2m: [55],
                precipitation_probability: [10],
                wind_speed_10m: [8],
                wind_direction_10m: [180],
                weather_code: [1],
            };

            mockFetch.mockResolvedValueOnce(makeMockResponse(hourly));

            const result = await client.getForecast(0, 0, sessionTime);

            expect(result.available).toBe(false);
            expect(result.reason).toBe('too_far');
        });
    });
});

describe('WeatherClient cache edge cases', () => {
    let client;
    beforeEach(() => {
        client = new WeatherClient();
    });

    it('evicts the oldest cache entry when exceeding maxCacheSize', async () => {
        const sessionTime = new Date();
        const rLat = Number(51.5).toFixed(2);
        const rLon = Number(-0.1).toFixed(2);
        const cacheKey = `${rLat},${rLon},${sessionTime.getTime()}`;

        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                current: { temp: 20 },
                current_units: { temp: 'C' },
                hourly: {
                    time: [Math.floor(sessionTime.getTime() / 1000)],
                    temperature_2m: [20],
                    relative_humidity_2m: [50],
                    precipitation_probability: [0],
                    wind_speed_10m: [10],
                    wind_direction_10m: [180],
                    weather_code: [0]
                }
            })
        });

        for (let i = 0; i < client.maxCacheSize; i++) {
            client.cache.set(`old-key-${i}`, { timestamp: Date.now(), data: {} });
        }

        await client.getForecast(51.5, -0.1, sessionTime);

        expect(client.cache.size).toBe(client.maxCacheSize);
        expect(client.cache.has('old-key-0')).toBe(false);
        expect(client.cache.has(cacheKey)).toBe(true);
    });

    it('deletes cache entry when entry timestamp is older than TTL', async () => {
        const sessionTime = new Date();
        const rLat = Number(51.5).toFixed(2);
        const rLon = Number(-0.1).toFixed(2);
        const cacheKey = `${rLat},${rLon},${sessionTime.getTime()}`;

        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                current: { temp: 20 },
                current_units: { temp: 'C' },
                hourly: {
                    time: [Math.floor(sessionTime.getTime() / 1000)],
                    temperature_2m: [20],
                    relative_humidity_2m: [50],
                    precipitation_probability: [0],
                    wind_speed_10m: [10],
                    wind_direction_10m: [180],
                    weather_code: [0]
                }
            })
        });

        const past = Date.now() - (client.cacheTTL + 1000);
        client.cache.set(cacheKey, { timestamp: past, data: {} });

        await client.getForecast(51.5, -0.1, sessionTime);
    });

    it('evicts the oldest wind field cache entry when exceeding maxCacheSize', async () => {
        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => [{ current: { wind_speed_10m: 10, wind_direction_10m: 180 } }]
        });

        // Fill cache
        for (let i = 0; i < client.maxCacheSize; i++) {
            client.windFieldCache.set(`old-key-${i}`, { timestamp: Date.now(), field: {} });
        }

        await client.getWindField(44, 46, 8, 10);

        expect(client.windFieldCache.size).toBe(client.maxCacheSize);
        expect(client.windFieldCache.has('old-key-0')).toBe(false);
    });

    describe('getWindField', () => {
        // Convenience bounds used across tests
        const minLat = 44, maxLat = 46, minLon = 8, maxLon = 10;

        const makeGridResponse = (n, speed, dir) => {
            const list = [];
            for (let i = 0; i < n * n; i++) {
                list.push({ current: { wind_speed_10m: speed, wind_direction_10m: dir } });
            }
            return { ok: true, json: async () => list };
        };

        it('evicts the oldest wind field cache entry when exceeding maxCacheSize', async () => {
            const mockFetch = vi.fn().mockResolvedValue(makeGridResponse(3, 10, 0));
            vi.stubGlobal('fetch', mockFetch);

            for (let i = 0; i < client.maxCacheSize; i++) {
                client.windFieldCache.set(`old-key-${i}`, { timestamp: Date.now(), field: {} });
            }

            expect(client.windFieldCache.size).toBe(client.maxCacheSize);

            await client.getWindField(minLat, maxLat, minLon, maxLon);

            expect(client.windFieldCache.size).toBe(client.maxCacheSize);
            expect(client.windFieldCache.has('old-key-0')).toBe(false);

            // Cache key snaps each bound to the nearest 0.5°
            const snap = 0.5;
            const cacheKey = [minLat, maxLat, minLon, maxLon]
                .map(v => (Math.round(v / snap) * snap).toFixed(1))
                .join(',');
            expect(client.windFieldCache.has(cacheKey)).toBe(true);
        });

        it('fetches a 3x3 grid in a single request and parses u/v vectors', async () => {
            const mockFetch = vi.fn().mockResolvedValue(makeGridResponse(3, 10, 0));
            vi.stubGlobal('fetch', mockFetch);

            const field = await client.getWindField(minLat, maxLat, minLon, maxLon);

            expect(mockFetch).toHaveBeenCalledOnce();
            expect(field.rows).toBe(3);
            expect(field.cols).toBe(3);
            expect(field.u).toHaveLength(9);
            expect(field.v).toHaveLength(9);
            // Wind from north (0°) blows south: u≈0, v≈-10
            expect(field.u[0]).toBeCloseTo(0, 6);
            expect(field.v[0]).toBeCloseTo(-10, 6);
            expect(field.maxLat).toBeGreaterThan(field.minLat);
            expect(field.maxLon).toBeGreaterThan(field.minLon);

            const url = mockFetch.mock.calls[0][0];
            const params = new URLSearchParams(url.split('?')[1]);
            expect(params.get('current')).toBe('wind_speed_10m,wind_direction_10m');
            expect(params.get('latitude').split(',')).toHaveLength(9);
            expect(params.get('longitude').split(',')).toHaveLength(9);
        });

        it('serves a cached field within the TTL without refetching', async () => {
            const mockFetch = vi.fn().mockResolvedValue(makeGridResponse(3, 5, 90));
            vi.stubGlobal('fetch', mockFetch);

            await client.getWindField(minLat, maxLat, minLon, maxLon);
            await client.getWindField(minLat, maxLat, minLon, maxLon);

            expect(mockFetch).toHaveBeenCalledOnce();
        });

        it('wraps a single-object response and leaves other cells at zero', async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: async () => ({ current: { wind_speed_10m: 12, wind_direction_10m: 270 } })
            });
            vi.stubGlobal('fetch', mockFetch);

            const field = await client.getWindField(minLat, maxLat, minLon, maxLon);

            // From west (270°) blows east: u≈+12
            expect(field.u[0]).toBeCloseTo(12, 6);
            expect(field.u[1]).toBe(0);
            expect(field.v[1]).toBe(0);
        });

        it('skips entries without current data', async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: async () => [{ current: { wind_speed_10m: 10, wind_direction_10m: 180 } }, {}, null]
            });
            vi.stubGlobal('fetch', mockFetch);

            const field = await client.getWindField(minLat, maxLat, minLon, maxLon);

            expect(field.v[0]).toBeCloseTo(10, 6); // from south -> +v
            expect(field.u[1]).toBe(0);
            expect(field.u[2]).toBe(0);
        });

        it('throws when the upstream response is not ok', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
            await expect(client.getWindField(minLat, maxLat, minLon, maxLon)).rejects.toThrow('Wind field API error');
        });

        it('re-throws network error when fetch fails', async () => {
            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));
            await expect(client.getWindField(minLat, maxLat, minLon, maxLon)).rejects.toThrow('Network error');
        });

        it('re-throws error when json parsing fails', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.reject(new SyntaxError('Unexpected token'))
            }));
            await expect(client.getWindField(minLat, maxLat, minLon, maxLon)).rejects.toThrow(SyntaxError);
        });
    });
});