import { travelersOn } from '../../lib/bookings';
import { travelerName } from '../../lib/travelers';
import type { Booking, Traveler } from '../../lib/types';
import { Avatars } from './Avatars';

/** Who is on a booking, as faces and in words, "Everyone" when it is the whole trip. Pressing it changes them. */
export function WhoButton({ booking, tripTravelers, travelers, onPress }: {
  booking: Pick<Booking, 'title' | 'travelers'>;
  /** The ids of the travelers on the trip. */
  tripTravelers: readonly string[];
  /** The people on the account, to name the ones on this booking. */
  travelers: readonly Traveler[];
  onPress: () => void;
}) {
  const on = travelersOn(booking, tripTravelers);
  const names = tripTravelers.every((id) => on.includes(id)) ? 'Everyone' : on.map((id) => travelerName(travelers, id)).join(', ');
  return (
    <button type="button" className="who-button" aria-label={`Travelers on ${booking.title}: ${names}. Change`} onClick={onPress}>
      <Avatars ids={[...on]} travelers={travelers} />
      <span>{names}</span>
    </button>
  );
}
