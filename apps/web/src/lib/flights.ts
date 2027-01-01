/**
 * What a flight's segments say, worked out in one place (#77): how long each
 * leg and connection takes, and what is missing. Nothing here guesses: a time
 * or zone that is not known gives "unknown", never a number.
 */
import type { AirportIndex } from './airports.ts';
import { toInstant, type ScheduledTime } from './time.ts';
import type { Booking, Segment } from './types.ts';

/** A connection shorter than this is marked as short. */
const SHORT_CONNECTION_MIN = 90;
const DAY_MIN = 1440;

/** The minutes from one scheduled time to a later one, or null when either is not known or they are out of order. */
function minutesBetween(from: ScheduledTime, to: ScheduledTime): number | null {
  const start = toInstant(from);
  const end = toInstant(to);
  if (start === null || end === null || end <= start) return null;
  return (end - start) / 60_000;
}

/** A length of time in words, such as `7 h 50 min`, `2 h` or `45 min`. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** How long a segment takes, from gate to gate, or null when it can't be known. */
export function flightMinutes(segment: Segment): number | null {
  return minutesBetween(segment.departs, segment.arrives);
}

/** The time between two segments. From 24 hours it is a stay: a return flight on the same booking, not a wait at the airport. */
export type Connection = { kind: 'short' | 'normal' | 'stay'; minutes: number } | { kind: 'unknown' };

/** What lies between landing from one segment and leaving on the next. */
export function connectionBetween(landed: Segment, next: Segment): Connection {
  const minutes = minutesBetween(landed.arrives, next.departs);
  if (minutes === null) return { kind: 'unknown' };
  if (minutes >= DAY_MIN) return { kind: 'stay', minutes };
  return { kind: minutes < SHORT_CONNECTION_MIN ? 'short' : 'normal', minutes };
}

/** Whether a flight has every departure and arrival time, lacks at least one, or has no segments yet. */
export type FlightState = 'complete' | 'time-unknown' | 'no-segments';

/** Works out a flight's state. A day without a time of day counts as a time that is not known. */
export function flightState({ segments }: Pick<Booking, 'segments'>): FlightState {
  if (!segments?.length) return 'no-segments';
  const known = (time: ScheduledTime) => Boolean(time?.local.includes('T'));
  return segments.every((s) => known(s.departs) && known(s.arrives)) ? 'complete' : 'time-unknown';
}

/** The city of an airport code, or the code itself while the list is loading or when it does not have it. */
export function cityOf(code: string, airports: AirportIndex | null): string {
  return airports?.byCode.get(code)?.city ?? code;
}
