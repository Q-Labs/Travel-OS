/**
 * Every clock time the app shows goes through this module (#71, decision 0008).
 * A scheduled time is the wall time on the ticket plus the IANA zone of the
 * airport: it is shown as that airport's local time with its zone label, never
 * converted to where the traveler is. The helpers are pure: they read the
 * device's 12 or 24-hour setting only when asked to, and take the clock as an
 * argument otherwise.
 */

/** A scheduled time: the wall time as printed on the ticket (`2027-03-14T18:35`) and the IANA zone of the airport. An empty `local` means the time is not known. A missing `zone` means the airport is not in the list, so the zone is not known. */
export type ScheduledTime = { local: string; zone: string | null } | null | undefined;

/** How a time of day is written: `24h` as 18:35, `12h` as 6:35 PM. */
export type ClockSetting = '12h' | '24h';

/** What a time that is not known reads as. It is words, never a blank and never a guess. */
export const NOT_KNOWN = 'Time not known';

/** A no-break space: it keeps AM or PM on the same line as the time. */
const NBSP = '\u00A0';
const MINUS = '\u2212';

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/** The parts of a wall time string, or null when it is empty or not a date and time. */
function wallParts(time: ScheduledTime): { y: number; mo: number; d: number; h: number; mi: number } | null {
  const m = time ? WALL_TIME.exec(time.local) : null;
  if (!m) return null;
  return { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]), h: Number(m[4]), mi: Number(m[5]) };
}

/**
 * The device's 12 or 24-hour setting, as far as the browser reports it: the
 * hour cycle of the device's locale. Browsers do not all pass on a phone's own
 * 12 or 24-hour switch (#71 checks this on real phones), so a caller that lets
 * a person choose passes that choice as `clock` and this is only the default.
 */
export function deviceClock(locale?: string | string[]): ClockSetting {
  // `hourCycle` is in the platform but not yet in the TypeScript library types.
  const resolved = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions() as { hourCycle?: string };
  const cycle = resolved.hourCycle;
  return cycle === 'h11' || cycle === 'h12' ? '12h' : '24h';
}

/** Writes a time of day (`18:35`) in the given setting: `18:35`, or `6:35 PM` with a no-break space before AM or PM. */
export function formatClock(hhmm: string, clock: ClockSetting): string {
  if (clock === '24h') return hhmm;
  const [hours, minutes] = hhmm.split(':');
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes}${NBSP}${hour < 12 ? 'AM' : 'PM'}`;
}

/** The offset of a zone from UTC, in minutes, at a moment. Throws RangeError for a zone name the platform does not know. */
export function zoneOffsetMinutes(zone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(instant));
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

/**
 * The moment (milliseconds since 1970) a scheduled time is, worked out with the
 * zone's rules on that day. It is the one conversion for ordering, the delay
 * timer and the calendar feed, and it is exact across a daylight-saving change.
 * It is null when the time or the zone is not known, so a caller says "unknown"
 * instead of guessing.
 */
export function toInstant(time: ScheduledTime): number | null {
  const p = wallParts(time);
  if (!p || !time?.zone) return null;
  const wall = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  try {
    // The offset is read at the guess; if that guess sits on the other side of a
    // clock change, the offset is read again at the corrected moment.
    const first = wall - zoneOffsetMinutes(time.zone, wall) * 60_000;
    return wall - zoneOffsetMinutes(time.zone, first) * 60_000;
  } catch {
    return null;
  }
}

/** The zone as it is named on the day of the time, such as `GMT+1` or `EDT`. Null when the zone is not known. */
export function zoneLabel(time: ScheduledTime): string | null {
  const instant = toInstant(time);
  if (instant === null || !time?.zone) return null;
  const name = new Intl.DateTimeFormat('en-US', { timeZone: time.zone, timeZoneName: 'short' })
    .formatToParts(new Date(instant))
    .find((p) => p.type === 'timeZoneName');
  /* v8 ignore next -- every IANA zone has a short name; the guard keeps the type honest */
  if (!name) return null;
  // ICU writes a zone that sits on UTC as `GMT+0`; a traveler reads `GMT`.
  return name.value === 'GMT+0' ? 'GMT' : name.value;
}

/**
 * How many local calendar days `to` falls after `from` (negative: before),
 * read straight off the two wall dates with no zone conversion, because that is
 * how a traveler sees it: leave on the 14th, land on the 15th. Zero when either
 * time is not known, so nothing is marked on a guess.
 */
export function dayOffset(from: ScheduledTime, to: ScheduledTime): number {
  const a = wallParts(from);
  const b = wallParts(to);
  if (!a || !b) return 0;
  return Math.round((Date.UTC(b.y, b.mo - 1, b.d) - Date.UTC(a.y, a.mo - 1, a.d)) / 86_400_000);
}

/** What the screen shows for one time. */
export type TimeDescription = {
  /** False for a time that is not known. */
  known: boolean;
  /** The time of day, or "Time not known". */
  text: string;
  /** The airport's zone label such as `GMT+1`, or null when it is not known. */
  zone: string | null;
  /** The mark for a different local day, such as `+1`, or null on the same day. */
  dayMark: string | null;
  /** The words for a screen reader instead of the mark, such as "next day". */
  dayLabel: string | null;
  /** The whole thing in one string for a screen reader or a plain-text place: time, zone and day. */
  label: string;
};

/** The words a screen reader says for a day mark. */
function dayWords(offset: number): string {
  if (offset === 1) return 'next day';
  if (offset === -1) return 'previous day';
  return offset > 0 ? `${offset} days later` : `${-offset} days earlier`;
}

/**
 * Describes one scheduled time for a screen: the airport's local time of day in
 * the device's 12 or 24-hour form, its zone label, and, when `after` is given
 * (the departure for an arrival), a `+1` mark with the words "next day" for a
 * screen reader if it falls on a later local day. A time that is not known reads
 * "Time not known". Pass `clock` to override the device's setting.
 */
export function describeTime(
  time: ScheduledTime,
  options: { clock?: ClockSetting; after?: ScheduledTime } = {},
): TimeDescription {
  const p = wallParts(time);
  if (!p) return { known: false, text: NOT_KNOWN, zone: null, dayMark: null, dayLabel: null, label: NOT_KNOWN };
  const hhmm = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
  const text = formatClock(hhmm, options.clock ?? deviceClock());
  const zone = zoneLabel(time);
  const offset = dayOffset(options.after, time);
  const dayMark = offset === 0 ? null : `${offset > 0 ? '+' : MINUS}${Math.abs(offset)}`;
  const dayLabel = offset === 0 ? null : dayWords(offset);
  const label = [zone ? `${text} ${zone}` : text, dayLabel].filter(Boolean).join(', ');
  return { known: true, text, zone, dayMark, dayLabel, label };
}
