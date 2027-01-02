/**
 * Who lands when (#81): every landing on a trip, grouped by airport and then by
 * arrival window, so people landing together can share one transfer. Worked out
 * from the flights, never stored. A landing with no known time is left out and
 * named, never placed on a guess.
 */
import { travelersOn } from './bookings.ts';
import { connectionBetween } from './flights.ts';
import { toInstant } from './time.ts';
import type { Booking, Segment } from './types.ts';

/** Landings at one airport this close to the one before are one window. */
const WINDOW_MIN = 90;
/** Landings at one airport this close to the one before are one visit to it. */
const VISIT_MIN = 24 * 60;

/** One flight landing where its travelers were going, not at a connection on the way. */
export type Landing = {
  flight: Booking;
  /** The first segment, which is where the journey began, and the last, which is the landing. */
  departs: Segment;
  arrives: Segment;
  from: string;
  /** The airports it connected at. */
  via: string[];
  /** When it lands, as a moment that can be compared across zones. */
  at: number;
  travelers: readonly string[];
};

/** Landings close enough together to share a transfer. `gapMinutes` is the time since the window before, null for the first. */
export type ArrivalWindow = { landings: Landing[]; travelers: string[]; spanMinutes: number; gapMinutes: number | null };

/** One visit to an airport: its windows in order, and the local day of the first. */
export type ArrivalPoint = { key: string; airport: string; date: string; windows: ArrivalWindow[] };

/** Whether a traveler stays between two segments. With a time missing, two calendar days apart is always a day or more; one day apart can still be a connection. */
function staysBetween(landed: Segment, next: Segment): boolean {
  const between = connectionBetween(landed, next);
  if (between.kind !== 'unknown') return between.kind === 'stay';
  const [from, to] = [landed.arrives, next.departs].map((time) => Date.parse(time?.local.slice(0, 10) ?? ''));
  return to - from >= 2 * 86_400_000; // never true when a day is not known
}

/** A booking's segments split into journeys: a stay in the middle ends one and starts the next. */
export function journeys(segments: readonly Segment[]): Segment[][] {
  const all: Segment[][] = [];
  segments.forEach((segment, i) => {
    if (i === 0 || staysBetween(segments[i - 1], segment)) all.push([segment]);
    else all[all.length - 1].push(segment);
  });
  return all;
}

/** Every arrival point of a trip in date order, and the flights that could not be placed because a landing time or its zone is not known. */
export function arrivalsOf(bookings: readonly Booking[], tripTravelers: readonly string[]): { points: ArrivalPoint[]; untimed: Booking[] } {
  const landings: Landing[] = [];
  const untimed: Booking[] = [];
  for (const flight of bookings.filter((b) => b.category === 'flight')) {
    const parts = journeys(flight.segments ?? []);
    const placed = parts.flatMap((part): Landing[] => {
      const [departs, arrives] = [part[0], part[part.length - 1]];
      const at = toInstant(arrives.arrives);
      if (at === null) return [];
      return [{ flight, departs, arrives, from: departs.from, via: part.slice(0, -1).map((s) => s.to), at, travelers: travelersOn(flight, tripTravelers) }];
    });
    landings.push(...placed);
    if (!parts.length || placed.length < parts.length) untimed.push(flight);
  }
  landings.sort((a, b) => a.at - b.at);

  const points: ArrivalPoint[] = [];
  const last = new Map<string, { point: ArrivalPoint; at: number }>();
  for (const landing of landings) {
    const airport = landing.arrives.to;
    const before = last.get(airport);
    const since = before ? (landing.at - before.at) / 60_000 : Infinity;
    const alone = { landings: [landing], travelers: [...landing.travelers], spanMinutes: 0 };
    let point = before?.point;
    if (!point || since > VISIT_MIN) {
      const date = landing.arrives.arrives!.local.slice(0, 10); // known, or it would not have been placed
      point = { key: `${airport} ${date}`, airport, date, windows: [{ ...alone, gapMinutes: null }] };
      points.push(point);
    } else if (since > WINDOW_MIN) {
      point.windows.push({ ...alone, gapMinutes: since });
    } else {
      const window = point.windows[point.windows.length - 1];
      window.landings.push(landing);
      window.travelers = [...new Set([...window.travelers, ...landing.travelers])];
      window.spanMinutes = (landing.at - window.landings[0].at) / 60_000;
    }
    last.set(airport, { point, at: landing.at });
  }
  return { points, untimed };
}

/** The transport already booked for a window: on the day of a landing, for someone in it, and not leaving before the first one lands. One that is booked comes before one still to do. Null when there is none. */
export function transferFor(window: ArrivalWindow, bookings: readonly Booking[], tripTravelers: readonly string[]): Booking | null {
  const days = window.landings.map((l) => l.arrives.arrives!.local.slice(0, 10)); // known, as above
  const fits = bookings.filter((booking) => {
    const day = booking.start?.local.slice(0, 10) || booking.travel_date;
    const starts = toInstant(booking.start);
    return booking.category === 'transport' && day !== undefined && days.includes(day)
      && (starts === null || starts >= window.landings[0].at)
      && travelersOn(booking, tripTravelers).some((id) => window.travelers.includes(id));
  });
  return fits.find((booking) => booking.status === 'done') ?? fits[0] ?? null;
}
