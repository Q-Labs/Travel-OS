/**
 * One day of a trip in true time order (#82): flights, timed bookings and
 * activities together. Worked out from the trip, never stored. Anything whose
 * moment is not known is listed apart and never guessed into the order.
 */
import { travelersOn } from './bookings.ts';
import { toInstant, type ScheduledTime } from './time.ts';
import type { Activity, Booking, ItineraryDay, Segment, Trip } from './types.ts';

/** One thing on a day. A flight is two: a departure and a landing, each with its segment. `time` is as written, and its zone is null when that can't be told. */
export type DayItem = { key: string; time: ScheduledTime } & (
  | { kind: 'depart' | 'arrive'; booking: Booking; segment: Segment; activity?: undefined }
  | { kind: 'booking'; booking: Booking; segment?: undefined; activity?: undefined }
  | { kind: 'activity'; activity: Activity; booking?: undefined; segment?: undefined }
);

const dayOf = (time: ScheduledTime) => time?.local.slice(0, 10) || null;

/** A flight from one zone to another. When only the day it lands is known, `lands` is the end of that day and `vagueDay` is the day. */
type Move = { from: string | null; leaves: number | null; to: string; lands: number; vagueDay: string | null };

function movesOf(bookings: readonly Booking[]): Move[] {
  return bookings.flatMap(({ segments = [] }) => segments.flatMap(({ departs, arrives }, i): Move[] => {
    if (!arrives?.zone) return [];
    // With no time, a landing is known to come before the next segment leaves.
    const known = toInstant(arrives) ?? toInstant(segments[i + 1]?.departs);
    const lands = known ?? toInstant({ local: `${dayOf(arrives)}T23:59`, zone: arrives.zone });
    if (lands === null) return [];
    return [{ from: departs?.zone ?? null, leaves: toInstant(departs), to: arrives.zone, lands, vagueDay: known === null ? dayOf(arrives) : null }];
  })).sort((a, b) => a.lands - b.lands);
}

/**
 * The zone an activity's clock time is in. An activity is saved with no zone,
 * so it is read where the travelers are at that time: each one where they last
 * landed, or where they began. Null when nobody is anywhere then, or when the
 * clock time is more than one moment, such as with travelers in two zones.
 */
function zoneOfActivity(local: string, travelers: readonly Move[][]): string | null {
  const readings = new Map<number, string>();
  for (const moves of travelers) {
    if (moves.some((m) => m.vagueDay === local.slice(0, 10) && m.from !== m.to)) return null;
    for (const zone of [moves[0].from, ...moves.map((m) => m.to)]) {
      const at = toInstant({ local, zone });
      if (zone === null || at === null || (moves.filter((m) => m.lands <= at).pop()?.to ?? moves[0].from) !== zone) continue;
      const inTheAir = moves.some((m) => m.leaves !== null && m.leaves < at && at < m.lands);
      if (!inTheAir) readings.set(at, zone);
    }
  }
  return readings.size === 1 ? [...readings.values()][0] : null;
}

/** What is on one day: `timed` in the order it happens, across zones, and `unplaced` for what has no time or no one reading of it. With no `tripTravelers`, everyone is taken to travel together. */
export function dayItems(date: string, itinerary: readonly ItineraryDay[], bookings: readonly Booking[], tripTravelers: readonly string[] = []): { timed: DayItem[]; unplaced: DayItem[] } {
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

  const people = [...new Set([...tripTravelers, ...bookings.flatMap((b) => b.travelers ?? [])])];
  const moves = (people.length ? people.map((id) => bookings.filter((b) => travelersOn(b, tripTravelers).includes(id))) : [bookings]).map(movesOf).filter((m) => m.length > 0);
  const zones = new Set(items.filter((i) => toInstant(i.time) !== null).map((i) => i.time!.zone)); // an instant needs a time
  const noZones = !moves.length && !zones.size;
  itinerary.filter((d) => d.date === date).flatMap((d) => d.activities).forEach((activity, i) => {
    const local = `${date}T${activity.time}`;
    const zone = moves.length ? zoneOfActivity(local, moves) : zones.size === 1 ? [...zones][0] : null;
    items.push({ kind: 'activity', key: `activity ${i}`, time: activity.time ? { local, zone } : null, activity });
  });

  // With no zone anywhere on the trip, the activities are all in the same one, whichever it is. A flight's two ends may not be.
  const at = (item: DayItem) => toInstant(noZones && item.kind === 'activity' && item.time ? { ...item.time, zone: 'UTC' } : item.time);
  const placed = items.flatMap((item) => {
    const moment = at(item);
    return moment === null ? [] : [{ item, moment }];
  });
  return {
    timed: placed.sort((a, b) => a.moment - b.moment).map((p) => p.item),
    unplaced: items.filter((item) => at(item) === null),
  };
}

const sameActivity = (a: Activity, b: Activity) =>
  a.title === b.title && a.time === b.time && a.location === b.location && a.cost === b.cost && a.duration === b.duration;

/**
 * The itinerary with one activity changed to `now`, or removed when that is
 * null. Activities have no id, so the one meant is the first on that day that
 * still reads as it did (`was`); two that read the same are interchangeable.
 * Null when there is none, because it was changed or removed elsewhere. A day
 * with nothing left on it and no summary goes too.
 */
export function changeActivity(itinerary: readonly ItineraryDay[], date: string, was: Activity, now: Activity | null): ItineraryDay[] | null {
  const at = itinerary.findIndex((d) => d.date === date && d.activities.some((a) => sameActivity(a, was)));
  if (at < 0) return null;
  const day = itinerary[at];
  const activities = [...day.activities];
  activities.splice(activities.findIndex((a) => sameActivity(a, was)), 1, ...(now ? [now] : []));
  return itinerary.flatMap((d, i) => (i !== at ? [d] : activities.length || d.summary ? [{ ...d, activities }] : []));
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
