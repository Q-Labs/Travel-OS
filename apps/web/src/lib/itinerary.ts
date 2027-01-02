/**
 * One day of a trip in true time order (#82): flights, timed bookings and
 * activities together. Worked out from the trip, never stored. Anything whose
 * moment is not known is listed apart and never guessed into the order.
 */
import { journeys } from './arrivals.ts';
import { toInstant, type ScheduledTime } from './time.ts';
import type { Activity, Booking, ItineraryDay, Segment, Trip } from './types.ts';

/** One thing on a day. A flight is two: a departure and a landing, each with its segment. `time` is as written, and its zone is null when that can't be told. */
export type DayItem = { key: string; time: ScheduledTime } & (
  | { kind: 'depart' | 'arrive'; booking: Booking; segment: Segment; activity?: undefined }
  | { kind: 'booking'; booking: Booking; segment?: undefined; activity?: undefined }
  | { kind: 'activity'; activity: Activity; booking?: undefined; segment?: undefined }
);

const dayOf = (time: ScheduledTime) => time?.local.slice(0, 10) || null;

/** A journey from one zone to another. When only the day it lands is known, `lands` is the end of that day and `vagueDay` is the day. */
type Move = { from: string | null; leaves: number | null; to: string; lands: number; vagueDay: string | null };

function movesOf(bookings: readonly Booking[]): Move[] {
  return bookings.flatMap((b) => journeys(b.segments ?? [])).flatMap((part): Move[] => {
    const { departs } = part[0];
    const { arrives } = part[part.length - 1];
    const day = dayOf(arrives);
    const exact = toInstant(arrives);
    const lands = exact ?? toInstant(arrives && { local: `${day}T23:59`, zone: arrives.zone });
    if (!arrives?.zone || lands === null) return [];
    return [{ from: departs?.zone ?? null, leaves: toInstant(departs), to: arrives.zone, lands, vagueDay: exact === null ? day : null }];
  }).sort((a, b) => a.lands - b.lands);
}

/**
 * The zone an activity's clock time is in. An activity is saved with no zone,
 * so it is read in the zone the trip is in at that time: where it last landed,
 * or where it began. Null when that gives no answer or more than one.
 */
function zoneOfActivity(local: string, moves: readonly Move[]): string | null {
  const day = local.slice(0, 10);
  if (moves.some((m) => m.vagueDay === day && m.from !== m.to)) return null;
  const began = moves[0].from;
  const zoneAt = (at: number) => moves.filter((m) => m.lands <= at).pop()?.to ?? began;
  const readings = [...new Set([began, ...moves.map((m) => m.to)])].flatMap((zone) => {
    const at = toInstant({ local, zone });
    if (at === null || zoneAt(at) !== zone) return [];
    return [{ zone, inTheAir: moves.some((m) => m.from === zone && m.leaves !== null && m.leaves <= at && at < m.lands) }];
  });
  const likely = readings.length > 1 ? readings.filter((r) => !r.inTheAir) : readings;
  return likely.length === 1 ? likely[0].zone : null;
}

/** What is on one day: `timed` in the order it happens, across zones, and `unplaced` for what has no time or no one reading of it. */
export function dayItems(date: string, itinerary: readonly ItineraryDay[], bookings: readonly Booking[]): { timed: DayItem[]; unplaced: DayItem[] } {
  const items: DayItem[] = bookings.flatMap((booking): DayItem[] => {
    const segments = (booking.segments ?? []).filter((s) => dayOf(s.departs) || dayOf(s.arrives));
    if (segments.length) {
      return segments.flatMap((segment): DayItem[] => {
        const leaves = dayOf(segment.departs) === date;
        // A segment with neither time is one thing to sort out, not two.
        const lands = dayOf(segment.arrives) === date && !(leaves && toInstant(segment.departs) === null && toInstant(segment.arrives) === null);
        return [
          ...(leaves ? [{ kind: 'depart' as const, key: `${segment.id} departs`, time: segment.departs, booking, segment }] : []),
          ...(lands ? [{ kind: 'arrive' as const, key: `${segment.id} arrives`, time: segment.arrives, booking, segment }] : []),
        ];
      });
    }
    return (dayOf(booking.start) ?? booking.travel_date) === date ? [{ kind: 'booking', key: booking.id, time: booking.start, booking }] : [];
  });

  const moves = movesOf(bookings);
  const zones = new Set(items.filter((i) => toInstant(i.time) !== null).map((i) => i.time!.zone)); // an instant needs a time
  const noZones = !moves.length && !zones.size;
  itinerary.filter((d) => d.date === date).flatMap((d) => d.activities).forEach((activity, i) => {
    const local = `${date}T${activity.time}`;
    const zone = moves.length ? zoneOfActivity(local, moves) : zones.size === 1 ? [...zones][0] : null;
    items.push({ kind: 'activity', key: `activity ${i}`, time: activity.time ? { local, zone } : null, activity });
  });

  // With no zone anywhere on the trip, the clock times are all in the same one, whichever it is.
  const at = (item: DayItem) => toInstant(noZones && item.time ? { ...item.time, zone: 'UTC' } : item.time);
  const placed = items.flatMap((item) => {
    const moment = at(item);
    return moment === null ? [] : [{ item, moment }];
  });
  return {
    timed: placed.sort((a, b) => a.moment - b.moment).map((p) => p.item),
    unplaced: items.filter((item) => at(item) === null),
  };
}

/** A day to show, and its number counted from the trip's first, or null outside the trip's dates. */
export type TripDay = { date: string; number: number | null };

/** Every day of the trip, and any other day that has something on it, in order. */
export function tripDays(trip: Pick<Trip, 'start_date' | 'end_date'>, itinerary: readonly ItineraryDay[], bookings: readonly Booking[]): TripDay[] {
  const numbers = new Map<string, number>();
  const { start_date: start, end_date: end } = trip;
  if (start && end) {
    for (let day = start, n = 1; day <= end; n += 1) {
      numbers.set(day, n);
      day = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    }
  }
  const used = [
    ...itinerary.map((d) => d.date),
    ...bookings.flatMap((b) => [dayOf(b.start), b.travel_date, ...(b.segments ?? []).flatMap((s) => [dayOf(s.departs), dayOf(s.arrives)])]),
  ].filter((d): d is string => Boolean(d));
  return [...new Set([...numbers.keys(), ...used])].sort().map((date) => ({ date, number: numbers.get(date) ?? null }));
}
