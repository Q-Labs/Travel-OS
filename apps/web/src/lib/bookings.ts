import { travelerName } from './travelers.ts';
import type { Booking, Traveler } from './types.ts';

/** The travelers a booking is for, by id. One that names nobody is for everyone on the trip, which is what every booking saved before #76 means. */
export function travelersOn(booking: Pick<Booking, 'travelers'>, tripTravelers: readonly string[]): readonly string[] {
  return booking.travelers?.length ? booking.travelers : tripTravelers;
}

/** Travelers in words: "Everyone" when they are exactly the people on a trip of more than one, and their names otherwise. */
export function travelersInWords(ids: readonly string[], tripTravelers: readonly string[], account: readonly Traveler[]): string {
  const everyone = ids.length !== 1 && ids.length === tripTravelers.length && tripTravelers.every((id) => ids.includes(id));
  return everyone ? 'Everyone' : ids.map((id) => travelerName(account, id)).join(', ');
}

/** What to store for the travelers picked. Everyone on the trip is stored as nobody in particular, so someone added to the trip later is on the booking too. */
export function travelersToStore(picked: readonly string[], tripTravelers: readonly string[]): string[] | undefined {
  const everyone = tripTravelers.length > 0 && picked.length === tripTravelers.length && tripTravelers.every((id) => picked.includes(id));
  return everyone ? undefined : [...picked];
}

/** Who can be picked for a booking: the trip's travelers (or the whole account while the trip has none), and anyone already on the booking. */
export function travelersToOffer(booking: Pick<Booking, 'travelers'>, tripTravelers: readonly string[], account: readonly Traveler[]): string[] {
  const onTrip = tripTravelers.length > 0 ? tripTravelers : account.map((t) => t.id);
  return [...new Set([...onTrip, ...(booking.travelers ?? [])])];
}
