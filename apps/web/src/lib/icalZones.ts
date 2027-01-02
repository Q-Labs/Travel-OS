/**
 * The VTIMEZONE blocks a calendar file must carry for every zone its events
 * name (RFC 5545 §3.6.5, #85). The clock changes are read from the platform's
 * own zone rules, so there is no second copy of them to keep up to date.
 */
import { zoneOffsetMinutes } from './time.ts';

const MINUTE = 60_000;
/** How far apart the offset is sampled. Short enough to see Morocco's month without summer time. */
const WEEK = 7 * 24 * 60 * MINUTE;

/** -300 → '-0500' */
function toICalOffset(minutes: number): string {
  const abs = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${String(Math.floor(abs / 60)).padStart(2, '0')}${String(abs % 60).padStart(2, '0')}`;
}

/** The first minute of the new offset, between a moment before a clock change and one after it. */
function changeBetween(zone: string, before: number, after: number): number {
  const old = zoneOffsetMinutes(zone, before);
  let low = before;
  let high = after;
  while (high - low > MINUTE) {
    const middle = low + Math.floor((high - low) / 2 / MINUTE) * MINUTE;
    if (zoneOffsetMinutes(zone, middle) === old) low = middle;
    else high = middle;
  }
  return high;
}

/**
 * One zone's VTIMEZONE lines: the offset it starts on, then every clock change
 * in the years given. Each change is written out with its own date, not as a
 * yearly rule, because rules differ by year and the feed is rebuilt on every
 * request anyway.
 */
export function zoneLines(zone: string, years: readonly number[]): string[] {
  const sorted = [...new Set(years)].sort((a, b) => a - b);
  let offset = zoneOffsetMinutes(zone, Date.UTC(sorted[0]!, 0, 1));
  const observances = [{ start: '19700101T000000', from: offset, to: offset }];
  for (const year of sorted) {
    const end = Date.UTC(year + 1, 0, 1);
    for (let at = Date.UTC(year, 0, 1); at < end; at += WEEK) {
      const next = Math.min(at + WEEK, end);
      const to = zoneOffsetMinutes(zone, next);
      if (to === offset) continue;
      // The start is written in the clock time that was showing until then.
      const local = new Date(changeBetween(zone, at, next) + offset * MINUTE).toISOString();
      observances.push({ start: local.slice(0, 19).replace(/[-:]/g, ''), from: offset, to });
      offset = to;
    }
  }
  const standard = Math.min(...observances.map((o) => o.to));
  return [
    'BEGIN:VTIMEZONE',
    `TZID:${zone}`,
    ...observances.flatMap(({ start, from, to }) => {
      const kind = to === standard ? 'STANDARD' : 'DAYLIGHT';
      return [`BEGIN:${kind}`, `DTSTART:${start}`, `TZOFFSETFROM:${toICalOffset(from)}`, `TZOFFSETTO:${toICalOffset(to)}`, `END:${kind}`];
    }),
    'END:VTIMEZONE',
  ];
}
