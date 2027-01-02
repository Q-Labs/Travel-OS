/**
 * What a forwarded email becomes once it is filed (#84): its bookings, who they
 * are for, and the bookings already on the trip that they repeat. Everything here
 * is shown to the person before anything is saved.
 */
import type { AirportIndex } from './airports.ts';
import { journeys } from './arrivals.ts';
import { travelersToStore } from './bookings.ts';
import { flightDate, routeOf } from './flights.ts';
import type { Booking, InboxItem, ParsedInbox, Traveler, Trip } from './types.ts';

/** A name's words in capitals, without accents or punctuation, so `DIAZ/ZOE` and `Zoë Díaz` read the same. */
const wordsOf = (name: string): string[] =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Airlines print a title straight after the first name: `EMERSON/AVERYMRS`. */
const TITLES = ['', 'MR', 'MRS', 'MS', 'MISS', 'MSTR'];

/**
 * Finds the people on the trip that the names on a ticket belong to. A traveler
 * matches when every word of their name is on the ticket. The fullest match wins;
 * when two people match equally well, neither is chosen. Names that are nobody on
 * the trip are returned as printed, never dropped.
 */
export function matchNames(names: readonly string[], tripTravelers: readonly string[], account: readonly Traveler[]): { matched: string[]; unmatched: string[] } {
  const people = account.filter((t) => tripTravelers.includes(t.id)).map(({ id, name }) => ({ id, words: wordsOf(name) })).filter((p) => p.words.length > 0);
  const matched = new Set<string>();
  const unmatched: string[] = [];
  for (const name of names) {
    const printed = wordsOf(name);
    const fits = people.filter(({ words }) => words.every((w) => TITLES.some((title) => printed.includes(w + title))));
    const fullest = Math.max(0, ...fits.map((p) => p.words.length));
    const best = fits.filter((p) => p.words.length === fullest);
    if (best.length === 1) matched.add(best[0].id);
    else unmatched.push(name);
  }
  return { matched: [...matched], unmatched };
}

/** What an email's cost is in the trip's currency: the number itself, or 0 when the email gives another currency, which is not converted or passed off as the trip's. */
export function costIn({ cost, currency }: Pick<ParsedInbox, 'cost' | 'currency'>, tripCurrency: string): number {
  return currency && currency !== tripCurrency ? 0 : cost;
}

/**
 * The bookings an email becomes on a trip. A flight home is a booking of its own,
 * as it is when it is typed, and the cost goes on the first alone. The ids come
 * from the email's, so filing it again changes the same bookings. When nobody on
 * the ticket can be matched the booking is for everyone.
 */
export function readBookings(
  { id, vendor, source, parsed }: InboxItem,
  trip: Pick<Trip, 'travelers' | 'budget_currency'>,
  account: readonly Traveler[],
  airports: AirportIndex | null,
): Booking[] {
  if (!parsed) return [];
  const { matched } = matchNames(parsed.passengers ?? [], trip.travelers, account);
  const shared = {
    category: parsed.type,
    title: parsed.title,
    vendor: vendor || undefined,
    status: parsed.confirmation ? 'done' : 'todo',
    source,
    cost: costIn(parsed, trip.budget_currency),
    confirmation: parsed.confirmation ?? undefined,
    travelers: matched.length ? travelersToStore(matched, trip.travelers) : undefined,
  } satisfies Omit<Booking, 'id'>;
  // Without segments, a flight's dates were read as words, as a hotel's or a tour's are, so they are kept as words.
  if (parsed.type !== 'flight' || !parsed.segments?.length) return [{ ...shared, id: `bk-${id}`, notes: parsed.dates }];
  return journeys(parsed.segments).map((segments, i) => ({
    ...shared,
    id: i === 0 ? `bk-${id}` : `bk-${id}-${i + 1}`,
    title: routeOf(segments, airports),
    cost: i === 0 ? shared.cost : 0,
    travel_date: segments[0].departs?.local.slice(0, 10) || undefined,
    segments,
  }));
}

/** Whether two bookings are the same thing booked: the same flight on the same day, or one confirmation code for the same route, or for the same day when a route isn't known. */
function sameBooking(read: Booking, existing: Booking): boolean {
  if (read.category !== existing.category) return false;
  const code = (b: Booking) => b.confirmation?.trim().toUpperCase();
  const sameCode = Boolean(code(read)) && code(read) === code(existing);
  if (read.segments?.length && existing.segments?.length) {
    const [a, b] = [read.segments, existing.segments];
    const flights = (segments: typeof a) => segments.flatMap(({ carrier, number, departs }) => (number && departs?.local ? [`${carrier} ${number} ${departs.local.slice(0, 10)}`] : []));
    const sameRoute = a[0].from === b[0].from && a[a.length - 1].to === b[b.length - 1].to;
    return flights(a).some((flight) => flights(b).includes(flight)) || (sameCode && sameRoute);
  }
  const [day, other] = [flightDate(read), flightDate(existing)];
  return sameCode && (!day || !other || day === other);
}

/** The bookings already on the trip that an email's repeat, by the id of the one that repeats them. What this same email filed before is not a repeat. */
export function matchesIn(read: readonly Booking[], existing: readonly Booking[]): Map<string, Booking> {
  const own = new Set(read.map((b) => b.id));
  const matches = new Map<string, Booking>();
  for (const booking of read) {
    const taken = [...matches.values()];
    const match = existing.find((b) => !own.has(b.id) && !taken.includes(b) && sameBooking(booking, b));
    if (match) matches.set(booking.id, match);
  }
  return matches;
}

/**
 * The email's bookings, each in the place of the one it repeats. What the email
 * says wins. What it doesn't say is kept: notes, a code, a status already done,
 * and the costs, when the email gives none at all. `saysWho` is whether the email,
 * or the person filing it, said who it is for; if not, the travelers stay too.
 */
export function replaceMatches(read: readonly Booking[], matches: ReadonlyMap<string, Booking>, saysWho: boolean): Booking[] {
  const priced = read.some((b) => b.cost > 0);
  return read.map((booking) => {
    const old = matches.get(booking.id);
    if (!old) return booking;
    return {
      ...old,
      ...booking,
      id: old.id,
      vendor: booking.vendor ?? old.vendor,
      confirmation: booking.confirmation ?? old.confirmation,
      status: old.status === 'done' ? old.status : booking.status,
      cost: priced ? booking.cost : old.cost,
      notes: old.notes ?? booking.notes,
      travelers: saysWho ? booking.travelers : old.travelers,
    };
  });
}
