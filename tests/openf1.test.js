import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchOpenF1Schedule, openF1ToErgastDateTime } from '../public/src/api/openf1.js';

describe('openf1', () => {
    let mockFetch;

    beforeEach(() => {
        mockFetch = vi.fn();
        vi.stubGlobal('fetch', mockFetch);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // fetchOpenF1Schedule requests meetings then sessions; queue both responses
    // and return the transformed races.
    const scheduleFrom = (meetings, sessions) => {
        mockFetch
            .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(meetings) })
            .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(sessions) });
        return fetchOpenF1Schedule();
    };

    describe('openF1ToErgastDateTime (direct unit tests)', () => {
        it('returns null when dateStr is absent, null, or empty', () => {
            expect(openF1ToErgastDateTime(null, '03:00:00')).toBeNull();
            expect(openF1ToErgastDateTime(undefined, '03:00:00')).toBeNull();
            expect(openF1ToErgastDateTime('', '03:00:00')).toBeNull();
        });

        it('parses embedded timezone offset directly and ignores gmtOffset', () => {
            const res = openF1ToErgastDateTime('2026-03-22T15:00:00+03:00', '-05:00:00');
            expect(res).toEqual({ date: '2026-03-22', time: '12:00:00Z' });
        });

        it('parses trailing Z timezone indicator', () => {
            const res = openF1ToErgastDateTime('2026-03-22T12:00:00Z', null);
            expect(res).toEqual({ date: '2026-03-22', time: '12:00:00Z' });
        });

        it('applies positive gmtOffset when no timezone is embedded in dateStr', () => {
            const res = openF1ToErgastDateTime('2026-03-22T15:00:00', '03:00:00');
            expect(res).toEqual({ date: '2026-03-22', time: '12:00:00Z' });
        });

        it('applies negative gmtOffset when no timezone is embedded in dateStr', () => {
            const res = openF1ToErgastDateTime('2026-10-19T14:00:00', '-05:00:00');
            expect(res).toEqual({ date: '2026-10-19', time: '19:00:00Z' });
        });

        it('handles date rollover when offset pushes UTC time past midnight', () => {
            const res = openF1ToErgastDateTime('2026-10-19T23:00:00', '-05:00:00');
            expect(res).toEqual({ date: '2026-10-20', time: '04:00:00Z' });
        });

        it('returns null if dateStr has no timezone and gmtOffset is missing', () => {
            expect(openF1ToErgastDateTime('2026-03-22T15:00:00', null)).toBeNull();
            expect(openF1ToErgastDateTime('2026-03-22T15:00:00', '')).toBeNull();
        });

        it('returns null if dateStr is invalid', () => {
            expect(openF1ToErgastDateTime('invalid-date-string', '03:00:00')).toBeNull();
        });

        it('handles GMT offsets with an explicit plus prefix', () => {
            const res = openF1ToErgastDateTime('2026-03-22T15:00:00', '+03:00:00');
            expect(res).toEqual({ date: '2026-03-22', time: '12:00:00Z' });
        });

        it('handles non-integer hour GMT offsets (e.g. half-hour offsets)', () => {
            const positiveHalfHour = openF1ToErgastDateTime('2026-03-22T15:30:00', '+05:30:00');
            expect(positiveHalfHour).toEqual({ date: '2026-03-22', time: '10:00:00Z' });

            const negativeHalfHour = openF1ToErgastDateTime('2026-03-22T10:00:00', '-03:30:00');
            expect(negativeHalfHour).toEqual({ date: '2026-03-22', time: '13:30:00Z' });
        });

        it('parses embedded negative timezone offset directly', () => {
            const res = openF1ToErgastDateTime('2026-03-22T15:00:00-04:00', '00:00:00');
            expect(res).toEqual({ date: '2026-03-22', time: '19:00:00Z' });
        });

        it('parses embedded timezone offset without colon formatting', () => {
            const res = openF1ToErgastDateTime('2026-03-22T15:00:00+0300', '00:00:00');
            expect(res).toEqual({ date: '2026-03-22', time: '12:00:00Z' });
        });

        it('handles year boundary rollover when offset pushes UTC time across New Year', () => {
            const res = openF1ToErgastDateTime('2026-12-31T23:00:00', '-05:00:00');
            expect(res).toEqual({ date: '2027-01-01', time: '04:00:00Z' });
        });

        it('returns null if dateStr with embedded timezone is invalid', () => {
            expect(openF1ToErgastDateTime('2026-99-99T15:00:00Z', null)).toBeNull();
        });
    });

    // The datetime conversion is an internal helper, exercised here through the
    // Race session of a minimal one-meeting schedule.
    describe('session datetime conversion', () => {
        const raceAt = (dateStart, gmtOffset) => scheduleFrom(
            [{ meeting_key: 1, meeting_name: 'Test GP', date_start: '2026-01-01T00:00:00Z' }],
            [{ meeting_key: 1, session_name: 'Race', date_start: dateStart, gmt_offset: gmtOffset }],
        );

        it('converts a positive GMT offset to UTC', async () => {
            // 15:00 local at UTC+3 → 12:00 UTC
            const [race] = await raceAt('2026-03-22T15:00:00', '03:00:00');
            expect(race.date).toBe('2026-03-22');
            expect(race.time).toBe('12:00:00Z');
        });

        it('converts a negative GMT offset to UTC', async () => {
            // 14:00 local at UTC-5 → 19:00 UTC
            const [race] = await raceAt('2026-10-19T14:00:00', '-05:00:00');
            expect(race.date).toBe('2026-10-19');
            expect(race.time).toBe('19:00:00Z');
        });

        it('rolls over to the next day when offset crosses midnight', async () => {
            // 23:00 local at UTC-5 → 04:00 UTC next day
            const [race] = await raceAt('2026-10-19T23:00:00', '-05:00:00');
            expect(race.date).toBe('2026-10-20');
            expect(race.time).toBe('04:00:00Z');
        });

        it('parses an ISO string that already carries its timezone offset', async () => {
            // OpenF1 normally returns date_start with an embedded offset; gmt_offset is ignored.
            // 15:00 at +03:00 → 12:00 UTC
            const [race] = await raceAt('2026-03-22T15:00:00+03:00', '03:00:00');
            expect(race.date).toBe('2026-03-22');
            expect(race.time).toBe('12:00:00Z');
        });

        it('parses an ISO string with a trailing Z', async () => {
            const [race] = await raceAt('2026-03-22T12:00:00Z', null);
            expect(race.date).toBe('2026-03-22');
            expect(race.time).toBe('12:00:00Z');
        });

        it('skips the session when no timezone is embedded and no gmt_offset is given', async () => {
            const [race] = await raceAt('2026-03-22T15:00:00', null);
            expect(race.date).toBeUndefined();
            expect(race.time).toBeUndefined();
        });

        it('skips the session for an absent datetime', async () => {
            const [race] = await raceAt(null, '03:00:00');
            expect(race.date).toBeUndefined();
            expect(race.time).toBeUndefined();
        });

        it('skips the session when the resulting datetime is invalid', async () => {
            const [race] = await raceAt('invalid-date', '03:00:00');
            expect(race.date).toBeUndefined();
            expect(race.time).toBeUndefined();
        });
    });

    describe('transformOpenF1 (via fetchOpenF1Schedule)', () => {
        const meetings = [
            {
                meeting_key: 2,
                circuit_key: 149,
                meeting_name: 'Saudi Arabian Grand Prix',
                circuit_short_name: 'Jeddah',
                location: 'Jeddah',
                country_name: 'Saudi Arabia',
                date_start: '2026-04-17T13:30:00',
            },
            {
                meeting_key: 1,
                circuit_key: 63,
                meeting_name: 'Bahrain Grand Prix',
                circuit_short_name: 'Sakhir',
                location: 'Sakhir',
                country_name: 'Bahrain',
                date_start: '2026-03-20T11:30:00',
            },
            {
                // Pre-season testing — no Race session, must be filtered out
                meeting_key: 99,
                circuit_key: 63,
                meeting_name: 'Pre-Season Testing',
                circuit_short_name: 'Sakhir',
                location: 'Sakhir',
                country_name: 'Bahrain',
                date_start: '2026-02-26T07:00:00',
            },
        ];
        const sessions = [
            { meeting_key: 1, session_name: 'Practice 1', date_start: '2026-03-20T11:30:00', gmt_offset: '03:00:00' },
            { meeting_key: 1, session_name: 'Qualifying', date_start: '2026-03-21T15:00:00', gmt_offset: '03:00:00' },
            { meeting_key: 1, session_name: 'Race',       date_start: '2026-03-22T15:00:00', gmt_offset: '03:00:00' },
            { meeting_key: 2, session_name: 'Race',       date_start: '2026-04-19T17:00:00', gmt_offset: '03:00:00' },
            { meeting_key: 99, session_name: 'Practice 1', date_start: '2026-02-26T07:00:00', gmt_offset: '03:00:00' },
        ];

        it('filters out non-race meetings and sorts by date', async () => {
            const races = await scheduleFrom(meetings, sessions);

            expect(races).toHaveLength(2);
            // Sorted chronologically: Bahrain (round 1) before Saudi (round 2)
            expect(races[0].raceName).toBe('Bahrain Grand Prix');
            expect(races[0].round).toBe('1');
            expect(races[1].raceName).toBe('Saudi Arabian Grand Prix');
            expect(races[1].round).toBe('2');
        });

        // OpenF1 keeps cancelled rounds (2026: Bahrain and Saudi Arabia in April)
        // with is_cancelled: true; Jolpica drops them, so counting them would put
        // every later round two numbers ahead of Jolpica's
        it('skips cancelled rounds, so round numbers match Jolpica', async () => {
            const meeting = (key, name, start, extra = {}) => ({
                meeting_key: key, circuit_key: 0, meeting_name: name, date_start: start, ...extra,
            });
            const race = (key, date, extra = {}) => ({
                meeting_key: key, session_name: 'Race', date_start: `${date}T15:00:00Z`, ...extra,
            });
            const races = await scheduleFrom(
                [
                    meeting(3, 'Japanese Grand Prix', '2026-03-27T02:30:00Z'),
                    meeting(4, 'Bahrain Grand Prix', '2026-04-10T11:30:00Z', { is_cancelled: true }),
                    meeting(5, 'Saudi Arabian Grand Prix', '2026-04-17T13:30:00Z', { is_cancelled: false }),
                    meeting(6, 'Miami Grand Prix', '2026-05-01T16:30:00Z', { is_cancelled: false }),
                ],
                [
                    race(3, '2026-03-29'),
                    race(4, '2026-04-12', { is_cancelled: true }),
                    // Cancelled at session level only
                    race(5, '2026-04-19', { is_cancelled: true }),
                    { meeting_key: 6, session_name: 'Sprint', date_start: '2026-05-02T16:00:00Z', is_cancelled: true },
                    race(6, '2026-05-03', { is_cancelled: false }),
                ],
            );

            expect(races.map(r => `${r.round} ${r.raceName}`)).toEqual([
                '1 Japanese Grand Prix',
                '2 Miami Grand Prix',
            ]);
            // A cancelled session is left out of a race that goes ahead
            expect(races[1].Sprint).toBeUndefined();
            expect(races[1].date).toBe('2026-05-03');
        });

        it('maps circuit_key to the Ergast circuitId', async () => {
            const races = await scheduleFrom(meetings, sessions);
            expect(races[0].Circuit.circuitId).toBe('bahrain');
            expect(races[1].Circuit.circuitId).toBe('jeddah');
        });

        it('produces Ergast-shaped session fields with UTC times', async () => {
            const races = await scheduleFrom(meetings, sessions);
            const bahrain = races[0];
            expect(bahrain.FirstPractice).toEqual({ date: '2026-03-20', time: '08:30:00Z' });
            expect(bahrain.Qualifying).toEqual({ date: '2026-03-21', time: '12:00:00Z' });
            expect(bahrain.date).toBe('2026-03-22');
            expect(bahrain.time).toBe('12:00:00Z');
        });

        it('handles all possible session types correctly', async () => {
            const allSessionsMtg = [{ meeting_key: 10, meeting_name: 'Sprint Weekend GP', date_start: '2026-07-01T10:00:00' }];
            const allSessions = [
                { meeting_key: 10, session_name: 'Practice 1', date_start: '2026-07-01T10:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Practice 2', date_start: '2026-07-01T14:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Practice 3', date_start: '2026-07-02T10:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Sprint Shootout', date_start: '2026-07-02T14:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Sprint Qualifying', date_start: '2026-07-02T16:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Sprint', date_start: '2026-07-03T10:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Qualifying', date_start: '2026-07-03T14:00:00Z', gmt_offset: null },
                { meeting_key: 10, session_name: 'Race', date_start: '2026-07-04T15:00:00Z', gmt_offset: null },
            ];
            const races = await scheduleFrom(allSessionsMtg, allSessions);
            const race = races[0];

            expect(race.FirstPractice).toEqual({ date: '2026-07-01', time: '10:00:00Z' });
            expect(race.SecondPractice).toEqual({ date: '2026-07-01', time: '14:00:00Z' });
            expect(race.ThirdPractice).toEqual({ date: '2026-07-02', time: '10:00:00Z' });
            // Sprint Shootout / Sprint Qualifying both map to SprintQualifying
            expect(race.SprintQualifying).toEqual({ date: '2026-07-02', time: '16:00:00Z' }); // Sprint Qualifying overwrites Shootout
            expect(race.Sprint).toEqual({ date: '2026-07-03', time: '10:00:00Z' });
            expect(race.Qualifying).toEqual({ date: '2026-07-03', time: '14:00:00Z' });
            expect(race.date).toBe('2026-07-04');
            expect(race.time).toBe('15:00:00Z');
        });

        // As OpenF1 really sends them: session_type is only the kind of session
        it('tells sessions apart by session_name, not session_type', async () => {
            const at = (session_name, session_type, date_start) => ({ meeting_key: 1, session_name, session_type, date_start });
            const [race] = await scheduleFrom(
                [{ meeting_key: 1, circuit_key: 153, meeting_name: 'Sprint GP', date_start: '2027-03-12T11:30:00+00:00' }],
                [
                    at('Practice 1', 'Practice', '2027-03-12T11:30:00+00:00'),
                    at('Sprint Qualifying', 'Qualifying', '2027-03-12T15:30:00+00:00'),
                    at('Race', 'Race', '2027-03-14T15:00:00+00:00'),
                    at('Sprint', 'Race', '2027-03-13T12:00:00+00:00'),
                    at('Qualifying', 'Qualifying', '2027-03-13T16:00:00+00:00'),
                ],
            );
            expect(race).toMatchObject({
                date: '2027-03-14', time: '15:00:00Z',
                FirstPractice: { date: '2027-03-12', time: '11:30:00Z' },
                SprintQualifying: { date: '2027-03-12', time: '15:30:00Z' },
                Sprint: { date: '2027-03-13', time: '12:00:00Z' },
                Qualifying: { date: '2027-03-13', time: '16:00:00Z' },
                Circuit: { circuitId: 'madring' },
            });
        });

        it('skips sessions with null date_start or gmt_offset', async () => {
            const mtgs = [{ meeting_key: 3, meeting_name: 'Test GP', circuit_short_name: 'Sakhir', location: 'Sakhir', country_name: 'Bahrain', date_start: '2026-05-01T12:00:00' }];
            const sess = [
                { meeting_key: 3, session_name: 'Practice 1', date_start: null, gmt_offset: '03:00:00' },
                { meeting_key: 3, session_name: 'Qualifying', date_start: '2026-05-02T15:00:00', gmt_offset: null },
                { meeting_key: 3, session_name: 'Race', date_start: '2026-05-03T15:00:00', gmt_offset: '03:00:00' },
            ];
            const races = await scheduleFrom(mtgs, sess);
            expect(races).toHaveLength(1);
            expect(races[0].FirstPractice).toBeUndefined();
            expect(races[0].Qualifying).toBeUndefined();
            expect(races[0].date).toBe('2026-05-03');
        });

        it('leaves coordinates empty (the map centre is derived from the track GeoJSON)', async () => {
            const races = await scheduleFrom(meetings, sessions);
            expect(races[0].Circuit.Location.lat).toBe('');
            expect(races[0].Circuit.Location.long).toBe('');
        });

        it('leaves circuitId null for an unknown circuit', async () => {
            const unknown = [{ meeting_key: 5, meeting_name: 'Mystery GP', circuit_short_name: 'Atlantis', date_start: '2026-05-01T12:00:00' }];
            const unknownSessions = [{ meeting_key: 5, session_name: 'Race', date_start: '2026-05-01T12:00:00', gmt_offset: '00:00:00' }];
            const races = await scheduleFrom(unknown, unknownSessions);
            expect(races[0].Circuit.circuitId).toBeNull();
        });

        it('handles a meeting with no sessions safely', async () => {
            const emptySessionMtg = [{ meeting_key: 6, meeting_name: 'No Sessions GP', date_start: '2026-06-01T12:00:00' }];
            const emptySessions = [];
            const races = await scheduleFrom(emptySessionMtg, emptySessions);
            expect(races).toHaveLength(0); // Because we filter out meetings with no "Race" session
        });
    });

    describe('fetchOpenF1Schedule', () => {
        it('fetches meetings + sessions and returns transformed races', async () => {
            const meetings = [{ meeting_key: 1, circuit_key: 63, meeting_name: 'Bahrain Grand Prix', circuit_short_name: 'Sakhir', location: 'Sakhir', country_name: 'Bahrain', date_start: '2026-03-20T11:30:00' }];
            const sessions = [{ meeting_key: 1, session_name: 'Race', date_start: '2026-03-22T15:00:00', gmt_offset: '03:00:00' }];

            mockFetch
                .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(meetings) })
                .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(sessions) });

            const races = await fetchOpenF1Schedule();

            expect(races).toHaveLength(1);
            expect(races[0].Circuit.circuitId).toBe('bahrain');
            expect(mockFetch).toHaveBeenCalledTimes(2);
            expect(mockFetch.mock.calls[0][0]).toContain('api.openf1.org/v1/meetings');
            expect(mockFetch.mock.calls[1][0]).toContain('api.openf1.org/v1/sessions');
        });

        it('throws when either OpenF1 endpoint returns non-OK', async () => {
            mockFetch
                .mockResolvedValueOnce({ ok: false, status: 403, json: () => Promise.resolve([]) })
                .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve([]) });

            await expect(fetchOpenF1Schedule()).rejects.toThrow('OpenF1 error');
        });
    });
});
