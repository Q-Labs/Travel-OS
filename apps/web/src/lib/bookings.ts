import type { Booking } from './types.ts';

/** The travelers a booking is for, by id. One that names nobody is for everyone on the trip, which is what every booking saved before #76 means. */
export function travelersOn(booking: Pick<Booking, 'travelers'>, tripTravelers: readonly string[]): readonly string[] {
  return booking.travelers?.length ? booking.travelers : tripTravelers;
}
