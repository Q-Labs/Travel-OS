import { flightMinutes } from './flights.ts';
import { zoneLines } from './icalZones.ts';
import { NOT_KNOWN } from './time.ts';
import type { Booking, Segment, Trip, TripDetail } from './types.ts';

/**
 * A minimal RFC 5545 writer.
 *
 * Hand-rolled rather than pulling in a dependency: the spec surface a read-only
 * trip feed needs is small, but the details are unforgiving — calendar clients
 * reject a document that gets line endings, folding or escaping wrong.
 */

const PRODID = '-//Travel OS//Trip Feed//EN';
const UID_DOMAIN = 'travel-os';
/** RFC 5545 §3.1: content lines are folded at 75 octets, excluding the CRLF. */
const MAX_OCTETS = 75;

const encoder = new TextEncoder();

/** RFC 5545 §3.3.11: backslash, semicolon, comma and newlines are escaped in TEXT values. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Folds a long content line, counting octets rather than characters so a
 * multi-byte character is never split across the boundary.
 */
function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_OCTETS) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > MAX_OCTETS) {
      parts.push(current);
      // Continuation lines begin with a single space, which counts toward the limit.
      current = ` ${char}`;
      bytes = 1 + size;
    } else {
      current += char;
      bytes += size;
    }
  }
  parts.push(current);
  return parts.join('\r\n');
}

/** '2026-09-12' → '20260912' */
function toICalDate(date: string): string {
  return date.replace(/-/g, '');
}

/** DTEND is exclusive for all-day events, so a trip ending the 20th ends on the 21st. */
function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return toICalDate(d.toISOString().slice(0, 10));
}

function toICalTimestamp(now: Date): string {
  return `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

/** What one event says. `when` is its DTSTART and DTEND lines. */
type CalendarEvent = { uid: string; when: [start: string, end: string]; summary: string; description: string };

function eventLines({ uid, when, summary, description }: CalendarEvent, stamp: string): string[] {
  const out = ['BEGIN:VEVENT', `UID:${escapeText(uid)}@${UID_DOMAIN}`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${escapeText(summary)}`];
  if (description) out.push(`DESCRIPTION:${escapeText(description)}`);
  out.push('END:VEVENT');
  return out;
}

/** An event that fills whole days, from the first to the last. */
function allDay(first: string, last = first): CalendarEvent['when'] {
  return [`DTSTART;VALUE=DATE:${toICalDate(first)}`, `DTEND;VALUE=DATE:${nextDay(last)}`];
}

/** A wall time and its zone: the calendar app turns it into the reader's own time. */
type ZonedTime = { local: string; zone: string };

/** When a segment leaves and lands, or null unless both moments are known and in order. */
function timesOf(segment: Segment): [ZonedTime, ZonedTime] | null {
  // A length is only known when both times and both zones are.
  return flightMinutes(segment) === null ? null : [segment.departs as ZonedTime, segment.arrives as ZonedTime];
}

/** `TZID=Europe/Lisbon:20260913T062500` */
function inZone({ local, zone }: ZonedTime): string {
  return `TZID=${zone}:${local.replace(/[-:]/g, '')}00`;
}

/** What is known of the times of a segment that can't be placed at a moment, in words. */
function knownTimes({ departs, arrives }: Segment): string {
  const [leaves, lands] = [departs?.local.slice(11), arrives?.local.slice(11)];
  if (!leaves && !lands) return NOT_KNOWN;
  return `${leaves ? `Departs ${leaves}` : 'Departure time not known'}, ${lands ? `arrives ${lands}` : 'arrival time not known'}`;
}

/**
 * One segment as an event: timed when both its times are known, otherwise on
 * its day, with what is known in words. Null when there is no day to put it on.
 */
function segmentEvent(uid: string, segment: Segment, booking: Booking): CalendarEvent | null {
  const { carrier, number, from, to, departs } = segment;
  const summary = [carrier, number, `${from} → ${to}`].filter(Boolean).join(' ');
  const about = [booking.vendor, booking.confirmation];
  const times = timesOf(segment);
  if (times) {
    const when: CalendarEvent['when'] = [`DTSTART;${inZone(times[0])}`, `DTEND;${inZone(times[1])}`];
    return { uid, when, summary, description: about.filter(Boolean).join(' · ') };
  }
  const day = departs?.local.slice(0, 10) || booking.travel_date;
  return day ? { uid, when: allDay(day), summary, description: [knownTimes(segment), ...about].filter(Boolean).join(' · ') } : null;
}

/**
 * The events of one booking: one per segment for a flight that has them,
 * otherwise one on its travel date. The ids come from the ids the booking and
 * segment are stored with, so neither their order nor an edit changes them.
 */
function bookingEvents(tripId: string, booking: Booking): CalendarEvent[] {
  if (booking.segments?.length) {
    return booking.segments.flatMap((segment) => segmentEvent(`segment-${tripId}-${booking.id}-${segment.id}`, segment, booking) ?? []);
  }
  if (!booking.travel_date) return [];
  return [{
    uid: `booking-${tripId}-${booking.id}`,
    when: allDay(booking.travel_date),
    summary: booking.title,
    description: [booking.vendor, booking.confirmation].filter(Boolean).join(' · '),
  }];
}

/** The definition of every zone the timed events of these bookings name, each once. */
function zonesOf(bookings: readonly Booking[]): string[] {
  const years = new Map<string, number[]>();
  for (const { local, zone } of bookings.flatMap((b) => b.segments ?? []).flatMap((s) => timesOf(s) ?? [])) {
    years.set(zone, [...(years.get(zone) ?? []), Number(local.slice(0, 4))]);
  }
  return [...years].flatMap(([zone, flown]) => zoneLines(zone, flown));
}

/**
 * Builds the iCalendar text for the calendar feed: an all-day event spanning
 * each dated trip that is not archived, a timed event for every flight segment
 * whose times are known, and an all-day event for every other booking that has
 * a date. Event ids are stable between runs, so a calendar client
 * updates an event instead of duplicating it. `options.now` is stamped on every
 * event. The result is the whole document, with CRLF line endings.
 */
export function buildCalendar(
  trips: Trip[],
  details: Record<string, TripDetail>,
  options: { now: Date },
): string {
  const stamp = toICalTimestamp(options.now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Travel OS',
  ];

  const shown = trips.filter((trip) => trip.stage !== 'archived');
  const bookingsOf = (trip: Trip) => details[trip.id]?.bookings ?? [];
  lines.push(...zonesOf(shown.flatMap(bookingsOf)));

  for (const trip of shown) {
    const events = bookingsOf(trip).flatMap((booking) => bookingEvents(trip.id, booking));
    // The trip-span event needs both ends; a trip still being planned may have
    // neither while already carrying dated bookings, which must still appear.
    if (trip.start_date && trip.end_date) {
      events.unshift({ uid: `trip-${trip.id}`, when: allDay(trip.start_date, trip.end_date), summary: trip.destination, description: trip.notes });
    }
    lines.push(...events.flatMap((event) => eventLines(event, stamp)));
  }

  lines.push('END:VCALENDAR');
  // RFC 5545 §3.1: the document is a sequence of content lines, each terminated
  // by CRLF — including the last one.
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
