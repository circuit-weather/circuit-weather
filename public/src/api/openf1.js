// OpenF1 schedule fallback.
//
// Called directly from the browser (not via the Cloudflare Worker) because
// OpenF1 blocks requests from datacenter IP ranges — the Worker's edge IPs get
// 403s, but a user's browser on a residential connection does not. This mirrors
// how Open-Meteo weather data is fetched directly client-side.

// Maps OpenF1 circuit_key (a stable integer ID) → Ergast circuitId so that track
// layers keep working when the schedule is served from the OpenF1 fallback.
//
// We deliberately key on circuit_key rather than circuit_short_name: OpenF1's names
// don't match what you'd expect (Monaco is "Monte Carlo", Spain is "Catalunya",
// Abu Dhabi is "Yas Marina Circuit", Brazil is "Interlagos"), so the numeric key is
// the reliable join. Values map to the Ergast circuitId used by CIRCUIT_MAP for the
// track GeoJSON overlays.
const OPENF1_CIRCUIT_MAP = {
    63: 'bahrain',
    149: 'jeddah',
    10: 'albert_park',
    46: 'suzuka',
    49: 'shanghai',
    151: 'miami',
    6: 'imola',
    22: 'monaco',
    23: 'villeneuve',
    15: 'catalunya',
    19: 'red_bull_ring',
    2: 'silverstone',
    7: 'spa',
    4: 'hungaroring',
    55: 'zandvoort',
    39: 'monza',
    144: 'baku',
    61: 'marina_bay',
    9: 'americas',
    65: 'rodriguez',
    14: 'interlagos',
    152: 'las_vegas',
    153: 'madring',
    147: 'portimao',
    59: 'istanbul',
    12: 'sepang',
    150: 'losail',
    70: 'yas_marina',
};

const OPENF1_BASE = 'https://api.openf1.org/v1';
const OPENF1_TIMEOUT_MS = 8000;

/**
 * Convert an OpenF1 local datetime string + GMT offset to Ergast date/time fields.
 * Returns null if the datetime is absent (some future sessions are not yet scheduled).
 *
 * OpenF1's date_start is normally a full ISO 8601 string that already carries its
 * timezone offset, e.g. "2026-03-22T15:00:00+03:00". In that case we parse it
 * directly and ignore gmtOffset. As a fallback, if date_start has no embedded
 * timezone (e.g. "2026-03-22T15:00:00"), we apply gmtOffset ("03:00:00" /
 * "-05:00:00") to derive UTC.
 */
export function openF1ToErgastDateTime(dateStr, gmtOffset) {
    if (!dateStr) return null;

    // If date_start already carries a timezone (trailing Z, or ±HH:MM after the time),
    // allow Date to parse it directly — it resolves to the correct UTC instant on its own.
    const hasTz = /(Z|[+-]\d{2}:?\d{2})$/.test(dateStr);
    let utcMs;
    if (hasTz) {
        utcMs = new Date(dateStr).getTime();
    } else {
        if (!gmtOffset) return null;
        const negative = gmtOffset.startsWith('-');
        const [h, m] = gmtOffset.replace(/^[-+]/, '').split(':').map(Number);
        const offsetMs = (negative ? -1 : 1) * (h * 60 + m) * 60000;
        utcMs = new Date(dateStr + 'Z').getTime() - offsetMs;
    }

    if (isNaN(utcMs)) return null;
    const utcDate = new Date(utcMs);
    return {
        date: utcDate.toISOString().slice(0, 10),
        time: utcDate.toISOString().slice(11, 19) + 'Z',
    };
}

/**
 * Transform OpenF1 meetings + sessions arrays into the Ergast
 * RaceTable.Races shape the rest of the app already consumes.
 */
function transformOpenF1(meetings, sessions) {
    const sessionsByMeeting = {};
    for (const s of sessions) {
        (sessionsByMeeting[s.meeting_key] ??= []).push(s);
    }

    // Keep meetings that still have a race: not pre-season testing (no Race
    // session), and not a cancelled round. OpenF1 keeps cancelled meetings in the
    // season with is_cancelled: true (2026's Bahrain and Saudi Arabian GPs), and
    // counting them would number every later round two ahead of Jolpica's, so
    // links like /f1/20/race would name another race once Jolpica is back
    const isOn = (item) => item.is_cancelled !== true;
    const raceMeetings = meetings
        .filter(m => isOn(m) && (sessionsByMeeting[m.meeting_key] ?? [])
            .some(s => s.session_name === 'Race' && isOn(s)))
        .map(m => ({ meeting: m, time: new Date(m.date_start).getTime() }))
        .sort((a, b) => a.time - b.time)
        .map(item => item.meeting);

    return raceMeetings.map((meeting, i) => {
        const msessions = sessionsByMeeting[meeting.meeting_key] ?? [];
        const circuitId = OPENF1_CIRCUIT_MAP[meeting.circuit_key] ?? null;

        const race = {
            round: String(i + 1),
            raceName: meeting.meeting_name,
            Circuit: {
                circuitId,
                circuitName: meeting.circuit_short_name,
                // No coordinates: the map centre is derived from the track GeoJSON.
                Location: { lat: '', long: '', locality: meeting.location, country: meeting.country_name },
            },
        };

        for (const s of msessions) {
            if (!isOn(s)) continue;
            const dt = openF1ToErgastDateTime(s.date_start, s.gmt_offset);
            if (!dt) continue;
            // session_type is only the kind ("Practice", "Qualifying", "Race", the
            // last also for sprints); session_name says which one it is
            switch (s.session_name) {
                case 'Practice 1':        race.FirstPractice    = dt; break;
                case 'Practice 2':        race.SecondPractice   = dt; break;
                case 'Practice 3':        race.ThirdPractice    = dt; break;
                case 'Sprint Shootout':
                case 'Sprint Qualifying': race.SprintQualifying = dt; break;
                case 'Sprint':            race.Sprint           = dt; break;
                case 'Qualifying':        race.Qualifying       = dt; break;
                case 'Race':
                    race.date = dt.date;
                    race.time = dt.time;
                    break;
            }
        }

        return race;
    });
}

/**
 * Fetch a season's schedule (this year's by default) directly from OpenF1 and
 * return it as an array of Ergast-shaped race objects. Throws on any
 * network/HTTP failure.
 * @param {number} [year]
 */
export async function fetchOpenF1Schedule(year = new Date().getFullYear()) {
    const signal = AbortSignal.timeout(OPENF1_TIMEOUT_MS);
    const init = { headers: { Accept: 'application/json' }, signal };

    const [meetingsRes, sessionsRes] = await Promise.all([
        fetch(`${OPENF1_BASE}/meetings?year=${year}`, init),
        fetch(`${OPENF1_BASE}/sessions?year=${year}`, init),
    ]);

    if (!meetingsRes.ok || !sessionsRes.ok) {
        throw new Error(`OpenF1 error: meetings=${meetingsRes.status} sessions=${sessionsRes.status}`);
    }

    const [meetings, sessions] = await Promise.all([meetingsRes.json(), sessionsRes.json()]);
    return transformOpenF1(meetings, sessions);
}
