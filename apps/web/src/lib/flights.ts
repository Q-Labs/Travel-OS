/**
 * What a flight's segments say, worked out in one place (#77): how long each
 * leg and connection takes, and what is missing. Nothing here guesses: a time
 * or zone that is not known gives "unknown", never a number.
 */
import type { AirportIndex } from './airports.ts';
import { toInstant, type ScheduledTime } from './time.ts';
import type { Booking, Segment, Trip } from './types.ts';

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

/** From the first departure to the last arrival. Null when it can't be known, or when there is, or could be, a stay in the middle, which makes it two journeys. */
export function journeyMinutes(segments: readonly Segment[]): number | null {
  const unbroken = segments.every((s, i) => i === 0 || ['short', 'normal'].includes(connectionBetween(segments[i - 1], s).kind));
  if (!segments.length || !unbroken) return null;
  return minutesBetween(segments[0].departs, segments[segments.length - 1].arrives);
}

/** The city of an airport code, or the code itself while the list is loading or when it does not have it. */
export function cityOf(code: string, airports: AirportIndex | null): string {
  return airports?.byCode.get(code)?.city ?? code;
}

/** A flight's route in words, such as `Newark to Lisbon`. */
export function routeOf(segments: readonly Segment[], airports: AirportIndex | null): string {
  return `${cityOf(segments[0].from, airports)} to ${cityOf(segments[segments.length - 1].to, airports)}`;
}

/** The day a flight leaves, on the departure airport's calendar, or the booking's own date before it has segments. Null when neither is known. */
export function flightDate({ segments, travel_date }: Pick<Booking, 'segments' | 'travel_date'>): string | null {
  return segments?.[0]?.departs?.local.slice(0, 10) || travel_date || null;
}

/** Flights that belong together on the Bookings tab. `date` is the day they all leave, or null when they differ or it isn't known. */
export type FlightLeg = { key: string; title: string; date: string | null; flights: Booking[] };

/**
 * Sorts flights by departure and groups them into the legs of a trip: getting
 * there (leaving by the first day), getting home (leaving on the last day or
 * after), and in between one leg for each route and day. Worked out from the
 * dates, not stored, so it follows when a flight or the trip moves. Flights
 * with no date come last, in their own group. `shown` leaves flights out of the
 * legs; pass it rather than a filtered list, since every flight helps tell the
 * way there from the way home.
 */
export function groupByLeg(
  flights: Booking[], trip: Pick<Trip, 'start_date' | 'end_date'>, airports: AirportIndex | null, shown: (flight: Booking) => boolean = () => true,
): FlightLeg[] {
  const { start_date: start, end_date: end } = trip;
  const sorted = flights
    .map((flight) => {
      const date = flightDate(flight);
      const departs = flight.segments?.[0]?.departs;
      // By the moment it leaves. With no time it counts as the end of its day, and with no day it comes last.
      const at = toInstant(departs) ?? toInstant({ local: `${date}T23:59`, zone: departs?.zone ?? 'UTC' }) ?? Infinity;
      return { flight, date, at };
    })
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
  const oneDay = Boolean(start) && start === end;
  const origin = sorted[0]?.flight.segments?.[0]?.from;

  const legs = new Map<string, FlightLeg>();
  for (const { flight, date } of sorted.filter((s) => shown(s.flight))) {
    const from = flight.segments?.[0]?.from;
    const to = flight.segments?.slice(-1)[0]?.to;
    const place = (): [key: string, title: string] => {
      if (!date) return ['undated', 'Date not known'];
      // On a one-day trip both ways leave on the same day; the one that goes back to where the day began is the way home.
      if (oneDay && date === start && (!origin || !to)) return [date, 'During the trip'];
      if (end && date >= end && (!oneDay || date > end || to === origin)) return ['home', 'Getting home'];
      if (start && date <= start) return ['there', 'Getting there'];
      if (!from || !to) return [date, 'During the trip'];
      return [`${date} ${from} ${to}`, `${cityOf(from, airports)} to ${cityOf(to, airports)}`];
    };
    const [key, title] = place();
    const leg = legs.get(key);
    if (!leg) {
      legs.set(key, { key, title, date, flights: [flight] });
      continue;
    }
    leg.flights.push(flight);
    if (leg.date !== date) leg.date = null;
  }
  return [...legs.values()];
}
