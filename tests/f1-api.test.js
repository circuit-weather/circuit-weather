import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { F1API } from '../public/src/api/F1API.js';
import { SafeStorage } from '../public/src/utils/storage.js';
import { SCHEDULE_CACHE_MS } from '../public/src/utils/schedule.js';

describe('F1API', () => {
    describe('parseRace', () => {
        // We only test parseRace, so we don't need to mock fetch/cache for the constructor
        const api = new F1API();

        it('should correctly parse a standard race weekend', () => {
            const raceData = {
                round: "1",
                raceName: "Bahrain Grand Prix",
                Circuit: { Location: { country: "Bahrain" } },
                date: "2023-03-05",
                time: "15:00:00Z",
                FirstPractice: { date: "2023-03-03", time: "11:30:00Z" },
                SecondPractice: { date: "2023-03-03", time: "15:00:00Z" },
                ThirdPractice: { date: "2023-03-04", time: "11:30:00Z" },
                Qualifying: { date: "2023-03-04", time: "15:00:00Z" }
            };

            const result = api.parseRace(raceData);

            expect(result.name).toBe("Bahrain Grand Prix");
            expect(result.round).toBe("1");
            expect(result.sessions).toHaveLength(5); // FP1, FP2, FP3, Quali, Race

            const sessionIds = result.sessions.map(s => s.id);
            expect(sessionIds).toEqual(['fp1', 'fp2', 'fp3', 'qualifying', 'race']);

            // Verify a specific session detail
            const fp1 = result.sessions.find(s => s.id === 'fp1');
            expect(fp1.name).toBe('FP1');
            expect(fp1.date).toBe('2023-03-03');
            expect(fp1.time).toBe('11:30:00Z');
        });

        it('should correctly parse a sprint race weekend', () => {
            const raceData = {
                round: "4",
                raceName: "Azerbaijan Grand Prix",
                Circuit: { Location: { country: "Azerbaijan" } },
                date: "2023-04-30",
                time: "11:00:00Z",
                FirstPractice: { date: "2023-04-28", time: "09:30:00Z" },
                Qualifying: { date: "2023-04-28", time: "13:00:00Z" },
                SprintQualifying: { date: "2023-04-29", time: "08:30:00Z" },
                Sprint: { date: "2023-04-29", time: "13:30:00Z" }
            };

            const result = api.parseRace(raceData);

            expect(result.name).toBe("Azerbaijan Grand Prix");
            expect(result.sessions).toHaveLength(5); // FP1, Quali, Sprint Quali, Sprint, Race

            const sessionIds = result.sessions.map(s => s.id);
            // The order depends on the implementation, but let's check content
            expect(sessionIds).toContain('fp1');
            expect(sessionIds).toContain('qualifying');
            expect(sessionIds).toContain('sprint-quali');
            expect(sessionIds).toContain('sprint');
            expect(sessionIds).toContain('race');

            // Ensure FP2/FP3 are NOT present
            expect(sessionIds).not.toContain('fp2');
            expect(sessionIds).not.toContain('fp3');
        });

        it('should handle missing sessions gracefully (e.g. Monaco usually has all, but maybe data is partial)', () => {
            const raceData = {
                round: "6",
                raceName: "Monaco Grand Prix",
                Circuit: { Location: { country: "Monaco" } },
                date: "2023-05-28",
                time: "13:00:00Z",
                // Only FP1 and Race are present in this partial data
                FirstPractice: { date: "2023-05-26", time: "11:30:00Z" }
            };

            const result = api.parseRace(raceData);

            expect(result.name).toBe("Monaco Grand Prix");
            expect(result.sessions).toHaveLength(2); // FP1 and Race (Race is always added manually at the end)

            const sessionIds = result.sessions.map(s => s.id);
            expect(sessionIds).toEqual(['fp1', 'race']);
        });
    });

    describe('getSchedule', () => {
        let api;
        let mockFetch;

        beforeEach(() => {
            vi.clearAllMocks();
            mockFetch = vi.fn();
            vi.stubGlobal('fetch', mockFetch);
            vi.spyOn(SafeStorage, 'getItem').mockImplementation(() => null);
            vi.spyOn(SafeStorage, 'setItem').mockImplementation(() => {});
            api = new F1API();
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('fetches and returns races from the API', async () => {
            const mockRaces = [
                { round: '1', raceName: 'Bahrain GP' },
                { round: '2', raceName: 'Saudi Arabian GP' },
            ];
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({
                    MRData: { RaceTable: { Races: mockRaces } }
                }),
            });

            const result = await api.getSchedule();
            expect(result).toEqual(mockRaces);
            expect(mockFetch).toHaveBeenCalledTimes(1);
        });

        it('caches the result on subsequent calls', async () => {
            const mockRaces = [{ round: '1', raceName: 'Test GP' }];
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({
                    MRData: { RaceTable: { Races: mockRaces } }
                }),
            });

            const first = await api.getSchedule();
            const second = await api.getSchedule();

            expect(first).toEqual(mockRaces);
            expect(second).toEqual(mockRaces);
            // fetch should only be called once due to caching
            expect(mockFetch).toHaveBeenCalledTimes(1);
        });

        // Minimal OpenF1 payload: one Bahrain race weekend
        const openF1Meetings = [{
            meeting_key: 1,
            circuit_key: 63,
            meeting_name: 'Bahrain Grand Prix',
            circuit_short_name: 'Sakhir',
            location: 'Sakhir',
            country_name: 'Bahrain',
            date_start: '2026-03-20T11:30:00',
            year: 2026,
        }];
        const openF1Sessions = [
            { meeting_key: 1, session_name: 'Practice 1', date_start: '2026-03-20T11:30:00', gmt_offset: '03:00:00' },
            { meeting_key: 1, session_name: 'Qualifying', date_start: '2026-03-21T15:00:00', gmt_offset: '03:00:00' },
            { meeting_key: 1, session_name: 'Race',       date_start: '2026-03-22T15:00:00', gmt_offset: '03:00:00' },
        ];
        const mockOpenF1Success = () => {
            mockFetch
                .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(openF1Meetings) })
                .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(openF1Sessions) });
        };

        it('falls back to OpenF1 when Jolpica returns a non-OK response', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockResolvedValueOnce({ ok: false, status: 500 }); // Jolpica
            mockOpenF1Success();

            const result = await api.getSchedule();

            expect(result).toHaveLength(1);
            expect(result[0].raceName).toBe('Bahrain Grand Prix');
            expect(result[0].Circuit.circuitId).toBe('bahrain');
            expect(result[0].date).toBe('2026-03-22');
            expect(result[0].time).toBe('12:00:00Z'); // 15:00 local UTC+3 → 12:00 UTC
            // 1 Jolpica + 2 OpenF1 (meetings + sessions)
            expect(mockFetch).toHaveBeenCalledTimes(3);
            // Result persisted to localStorage
            expect(SafeStorage.setItem).toHaveBeenCalledWith('f1_schedule_cache', expect.any(String));
            warnSpy.mockRestore();
        });

        it('falls back to OpenF1 when the Jolpica fetch throws (network error)', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch')); // Jolpica
            mockOpenF1Success();

            const result = await api.getSchedule();

            expect(result).toHaveLength(1);
            expect(result[0].raceName).toBe('Bahrain Grand Prix');
            warnSpy.mockRestore();
        });

        it('observes fallback openF1 logic for F1API current season fallback when global fetch fails once', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch')); // Jolpica fails once
            mockOpenF1Success();

            const result = await api.getSchedule();

            expect(result).toHaveLength(1);
            expect(result[0].raceName).toBe('Bahrain Grand Prix');
            expect(mockFetch).toHaveBeenCalledTimes(3); // 1 failed Jolpica + 2 OpenF1
            warnSpy.mockRestore();
        });

        it('records scheduleSource as jolpica on the primary path', async () => {
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({ MRData: { RaceTable: { Races: [{ round: '1', raceName: 'Test GP' }] } } }),
            });
            await api.getSchedule();
            expect(api.scheduleSource).toBe('jolpica');
        });

        it('records scheduleSource as openf1 when the fallback is used', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockResolvedValueOnce({ ok: false, status: 500 }); // Jolpica
            mockOpenF1Success();
            await api.getSchedule();
            expect(api.scheduleSource).toBe('openf1');
            warnSpy.mockRestore();
        });

        it('persists the source to localStorage and restores it from cache', async () => {
            const persisted = { timestamp: Date.now(), races: [{ round: '1', raceName: 'Cached Grand Prix', date: '2099-03-01' }], source: 'jolpica' };
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify(persisted));
            const races = await api.getSchedule();
            expect(races[0].raceName).toBe('Cached Grand Prix');
            expect(api.scheduleSource).toBe('jolpica');
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it('tries Jolpica again rather than reuse a fresh copy from the OpenF1 fallback', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            mockFetch.mockResolvedValueOnce({ ok: false, status: 500 }); // Jolpica
            mockOpenF1Success();
            await api.getSchedule();

            // The persisted cache payload should carry the originating source
            const persisted = JSON.parse(SafeStorage.setItem.mock.calls.at(-1)[1]);
            expect(persisted.source).toBe('openf1');

            // Next load: Jolpica is back, so its schedule (and round numbers) win
            const fresh = new F1API();
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify(persisted));
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({ MRData: { RaceTable: { Races: [{ round: '1', raceName: 'Jolpica Grand Prix' }] } } }),
            });
            const races = await fresh.getSchedule();
            expect(races[0].raceName).toBe('Jolpica Grand Prix');
            expect(fresh.scheduleSource).toBe('jolpica');
            warnSpy.mockRestore();
        });

        it('throws a tagged schedule error when both Jolpica and OpenF1 fail', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockFetch
                .mockResolvedValueOnce({ ok: false, status: 500 }) // Jolpica
                .mockResolvedValueOnce({ ok: false, status: 403 }) // OpenF1 meetings
                .mockResolvedValueOnce({ ok: false, status: 403 }); // OpenF1 sessions

            await expect(api.getSchedule()).rejects.toThrow('F1_SCHEDULE_UNAVAILABLE:jolpica,openf1');
            warnSpy.mockRestore();
            errorSpy.mockRestore();
        });

        it('falls back to an expired localStorage schedule when both sources fail', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const expired = {
                timestamp: Date.now() - SCHEDULE_CACHE_MS - 1000,
                races: [{ round: '1', raceName: 'Old Grand Prix' }],
                source: 'openf1',
            };
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify(expired));
            mockFetch
                .mockResolvedValueOnce({ ok: false, status: 429 }) // Jolpica
                .mockResolvedValueOnce({ ok: false, status: 401 }) // OpenF1 meetings
                .mockResolvedValueOnce({ ok: false, status: 401 }); // OpenF1 sessions

            const result = await api.getSchedule();

            expect(result).toEqual(expired.races);
            expect(api.scheduleSource).toBe('openf1');
            // The expired copy is not re-saved, so the next load still retries the sources
            expect(SafeStorage.setItem).not.toHaveBeenCalled();
            warnSpy.mockRestore();
            errorSpy.mockRestore();
        });

        it('prefers a fresh fetch over an expired localStorage schedule', async () => {
            const expired = {
                timestamp: Date.now() - SCHEDULE_CACHE_MS - 1000,
                races: [{ round: '1', raceName: 'Old Grand Prix' }],
            };
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify(expired));
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({ MRData: { RaceTable: { Races: [{ round: '1', raceName: 'New Grand Prix' }] } } }),
            });

            const result = await api.getSchedule();

            expect(result[0].raceName).toBe('New Grand Prix');
            expect(api.scheduleSource).toBe('jolpica');
        });

        it('handles network rejections in both Jolpica and OpenF1 fallback', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const jolpicaErr = new TypeError('Jolpica network error');
            const openF1Err = new TypeError('OpenF1 network error');

            mockFetch
                .mockRejectedValueOnce(jolpicaErr) // Jolpica fetch throws network error
                .mockRejectedValueOnce(openF1Err);  // OpenF1 fetch throws network error

            await expect(api.getSchedule()).rejects.toThrow('F1_SCHEDULE_UNAVAILABLE:jolpica,openf1:ALL_SOURCES_FAILED');

            expect(warnSpy).toHaveBeenCalledWith(
                'Jolpica schedule fetch failed, trying OpenF1 fallback:',
                jolpicaErr
            );
            expect(errorSpy).toHaveBeenCalledWith(
                'OpenF1 fallback also failed:',
                openF1Err
            );

            warnSpy.mockRestore();
            errorSpy.mockRestore();
        });

        describe('while Jolpica has no upcoming season', () => {
            const season = (year, races) => ({ ok: true, json: () => Promise.resolve({ MRData: { RaceTable: { season: String(year), Races: races } } }) });
            const finale = { round: '23', raceName: 'Abu Dhabi GP', date: '2026-12-06', time: '13:00:00Z' };
            const meetings = [{ ...openF1Meetings[0], date_start: '2027-03-12T11:30:00+00:00', year: 2027 }];
            const sessions = [{ meeting_key: 1, session_type: 'Race', session_name: 'Race', date_start: '2027-03-14T15:00:00+00:00' }];
            const ok = (body) => ({ ok: true, json: () => Promise.resolve(body) });
            const openF1Urls = () => mockFetch.mock.calls.map(c => c[0]).filter(u => u.includes('openf1'));

            beforeEach(() => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(Date.parse('2027-01-02T00:00:00Z'));
                vi.spyOn(console, 'warn').mockImplementation(() => {});
                vi.spyOn(console, 'error').mockImplementation(() => {});
            });

            afterEach(() => vi.useRealTimers());

            it("uses OpenF1's calendar when Jolpica's new season is empty", async () => {
                mockFetch.mockResolvedValueOnce(season(2027, [])).mockResolvedValueOnce(ok(meetings)).mockResolvedValueOnce(ok(sessions));
                const races = await api.getSchedule();
                expect(races.map(r => r.date)).toEqual(['2027-03-14']);
                expect(api.scheduleSource).toBe('openf1');
                expect(openF1Urls().every(u => u.endsWith('year=2027'))).toBe(true);
            });

            it("asks OpenF1 for next year while Jolpica's current season is the finished one", async () => {
                vi.setSystemTime(Date.parse('2026-12-20T00:00:00Z'));
                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce(season(2027, []))
                    .mockResolvedValueOnce(ok(meetings)).mockResolvedValueOnce(ok(sessions));
                expect((await api.getSchedule())[0].date).toBe('2027-03-14');
                expect(openF1Urls()).toHaveLength(2);
                expect(openF1Urls().every(u => u.endsWith('year=2027'))).toBe(true);
            });

            it('keeps the finished season when OpenF1 has no calendar either', async () => {
                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce(season(2027, []))
                    .mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([]));
                expect(await api.getSchedule()).toEqual([finale]);
                expect(api.scheduleSource).toBe('jolpica');
            });

            it('prefers a saved copy of the next season to the finished one when OpenF1 fails', async () => {
                const saved = [{ round: '1', raceName: 'Bahrain Grand Prix', date: '2027-03-14', time: '15:00:00Z' }];
                SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({ timestamp: Date.now(), races: saved, source: 'openf1' }));
                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce(season(2027, []))
                    .mockResolvedValue({ ok: false, status: 401 });
                expect(await api.getSchedule()).toEqual(saved);
                expect(api.scheduleSource).toBe('openf1');
            });

            it('does not reuse a saved empty schedule', async () => {
                SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({ timestamp: Date.now(), races: [], source: 'jolpica' }));
                mockFetch.mockResolvedValueOnce(season(2027, [])).mockResolvedValueOnce(ok(meetings)).mockResolvedValueOnce(ok(sessions));
                expect(await api.getSchedule()).toHaveLength(1);
            });

            it('reports an error rather than an empty schedule when nothing has races', async () => {
                mockFetch.mockResolvedValueOnce(season(2027, [])).mockResolvedValue({ ok: false, status: 401 });
                await expect(api.getSchedule()).rejects.toThrow('F1_SCHEDULE_UNAVAILABLE');
                expect(SafeStorage.setItem).not.toHaveBeenCalled();
            });
        });

        it('returns cached data from localStorage if valid', async () => {
            const mockRaces = [{ round: '3', raceName: 'Local Storage GP' }];
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({
                timestamp: Date.now(),
                races: mockRaces
            }));

            const result = await api.getSchedule();

            expect(result).toEqual(mockRaces);
            expect(mockFetch).not.toHaveBeenCalled();
            expect(SafeStorage.getItem).toHaveBeenCalledWith('f1_schedule_cache');
        });

        it('fetches fresh data if localStorage cache is expired', async () => {
            const mockRaces = [{ round: '4', raceName: 'Fresh GP' }];
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({
                timestamp: Date.now() - (8 * 24 * 60 * 60 * 1000), // 8 days ago (past 7-day TTL)
                races: [{ round: '3', raceName: 'Expired GP' }]
            }));
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({
                    MRData: { RaceTable: { Races: mockRaces } }
                }),
            });

            const result = await api.getSchedule();

            expect(result).toEqual(mockRaces);
            expect(mockFetch).toHaveBeenCalledTimes(1);
            expect(SafeStorage.setItem).toHaveBeenCalledWith('f1_schedule_cache', expect.any(String));
        });

        it('re-fetches a stored schedule after an hour on the day of an event', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                // Qualifying's own start, so it is "today" in any time zone
                vi.setSystemTime(Date.parse('2026-11-07T11:40:00Z'));
                const race = {
                    round: '22', raceName: 'Qatar GP', date: '2026-11-08', time: '16:00:00Z',
                    Qualifying: { date: '2026-11-07', time: '11:40:00Z' }
                };
                SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({ timestamp: Date.now() - 2 * 60 * 60 * 1000, races: [race] }));
                const fresh = [{ ...race, time: '17:00:00Z' }];
                mockFetch.mockResolvedValueOnce({
                    ok: true,
                    json: () => Promise.resolve({ MRData: { RaceTable: { Races: fresh } } }),
                });

                expect(await api.getSchedule()).toEqual(fresh);
                expect(mockFetch).toHaveBeenCalledTimes(1);

                // Within the hour, the saved copy is used
                const again = new F1API();
                SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({ timestamp: Date.now() - 30 * 60 * 1000, races: [race] }));
                expect(await again.getSchedule()).toEqual([race]);
                expect(mockFetch).toHaveBeenCalledTimes(1);
            } finally {
                vi.useRealTimers();
            }
        });

        it('fetches fresh data if localStorage contains invalid JSON', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const mockRaces = [{ round: '5', raceName: 'Invalid Cache GP' }];
            SafeStorage.getItem.mockReturnValueOnce('invalid-json');
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({
                    MRData: { RaceTable: { Races: mockRaces } }
                }),
            });

            const result = await api.getSchedule();

            expect(result).toEqual(mockRaces);
            expect(mockFetch).toHaveBeenCalledTimes(1);
            expect(SafeStorage.setItem).toHaveBeenCalledWith('f1_schedule_cache', expect.any(String));
            expect(warnSpy).toHaveBeenCalledWith('Failed to parse cached schedule:', expect.any(SyntaxError));
            warnSpy.mockRestore();
        });

        it('bypasses localStorage cache if races is not an array (poisoned cache)', async () => {
            const mockRaces = [{ round: '6', raceName: 'Fresh After Poison GP' }];
            SafeStorage.getItem.mockReturnValueOnce(JSON.stringify({
                timestamp: Date.now(),
                races: 'not-an-array'
            }));
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({
                    MRData: { RaceTable: { Races: mockRaces } }
                }),
            });

            const result = await api.getSchedule();

            expect(result).toEqual(mockRaces);
            expect(mockFetch).toHaveBeenCalledTimes(1);
        });

        it('logs warnings when Jolpica fails and errors when OpenF1 fallback also fails', async () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            mockFetch
                .mockResolvedValueOnce({ ok: false, status: 500 }) // Jolpica HTTP error
                .mockResolvedValueOnce({ ok: false, status: 500 }); // OpenF1 fallback failure

            await expect(api.getSchedule()).rejects.toThrow('F1_SCHEDULE_UNAVAILABLE:jolpica,openf1:ALL_SOURCES_FAILED');

            expect(warnSpy).toHaveBeenCalledWith(
                'Jolpica schedule fetch failed, trying OpenF1 fallback:',
                expect.any(Error)
            );
            expect(errorSpy).toHaveBeenCalledWith(
                'OpenF1 fallback also failed:',
                expect.any(Error)
            );

            warnSpy.mockRestore();
            errorSpy.mockRestore();
        });
    });

    describe('fetchFromJolpica', () => {
        let api;
        let mockFetch;

        beforeEach(() => {
            vi.clearAllMocks();
            mockFetch = vi.fn();
            vi.stubGlobal('fetch', mockFetch);
            api = new F1API();
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('throws an error if response is not ok', async () => {
            mockFetch.mockResolvedValueOnce({
                ok: false,
                status: 404,
            });

            await expect(api.fetchFromJolpica()).rejects.toThrow('HTTP 404');
        });

        it('propagates network errors when fetch rejects', async () => {
            const networkError = new TypeError('Failed to fetch');
            mockFetch.mockRejectedValueOnce(networkError);

            await expect(api.fetchFromJolpica()).rejects.toThrow('Failed to fetch');
        });

        describe('after the last race of the season', () => {
            const season = (year, races) => ({ ok: true, json: () => Promise.resolve({ MRData: { RaceTable: { season: String(year), Races: races } } }) });
            const finale = { round: '24', raceName: 'Abu Dhabi GP', date: '2026-12-06', time: '13:00:00Z' };
            const opener = { round: '1', raceName: 'Australian GP', date: '2027-03-07', time: '04:00:00Z' };

            beforeEach(() => {
                vi.useFakeTimers({ toFake: ['Date'] });
                vi.setSystemTime(Date.parse('2026-12-10T00:00:00Z'));
            });

            afterEach(() => vi.useRealTimers());

            it("uses next season's calendar once it is published", async () => {
                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce(season(2027, [opener]));
                expect(await api.fetchFromJolpica()).toEqual([opener]);
                expect(mockFetch.mock.calls.map(c => c[0])).toEqual(['/api/f1/current.json', '/api/f1/2027.json']);
            });

            it("keeps the finished season while next season's is not out", async () => {
                vi.spyOn(console, 'warn').mockImplementation(() => {});
                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce(season(2027, []));
                expect(await api.fetchFromJolpica()).toEqual([finale]);

                mockFetch.mockResolvedValueOnce(season(2026, [finale])).mockResolvedValueOnce({ ok: false, status: 503 });
                expect(await api.fetchFromJolpica()).toEqual([finale]);
            });

            it('does not look ahead while the season is still running', async () => {
                vi.setSystemTime(Date.parse('2026-12-01T00:00:00Z'));
                mockFetch.mockResolvedValueOnce(season(2026, [finale]));
                expect(await api.fetchFromJolpica()).toEqual([finale]);
                expect(mockFetch).toHaveBeenCalledTimes(1);
            });
        });

        it('returns empty array if MRData or RaceTable or Races are undefined', async () => {
            mockFetch.mockResolvedValueOnce({
                ok: true,
                json: () => Promise.resolve({ MRData: {} }),
            });

            const races = await api.fetchFromJolpica();
            expect(races).toEqual([]);
        });
    });
});
