import { Link } from 'react-router-dom';
import type { AirportIndex } from '../../lib/airports';
import { fmtMoneyIn } from '../../lib/currency';
import { flightDate, flightState } from '../../lib/flights';
import { fmtDate } from '../../lib/utils';
import type { Booking, BookingStatus, Traveler, Trip } from '../../lib/types';
import { Icon } from '../atoms/Icon';
import { FlightSegments } from './FlightSegments';
import { FlightStatus } from './FlightStatus';
import { WhoButton } from './WhoButton';

/**
 * One flight on the Bookings tab: what it is, its segments, who is on it in
 * words, and its cost in the trip's currency. Pressing the status steps it to
 * `next`. A flight with a time missing reads "Needs review" and its status
 * can't be stepped, because only adding the time settles it.
 */
export function FlightCard({ to, open = false, flight, trip, travelers, airports, next, onStep, onWho }: {
  /** The flight's own address, which its title links to. */
  to: string;
  /** Whether that is the flight open beside the list. */
  open?: boolean;
  flight: Booking;
  trip: Pick<Trip, 'travelers' | 'budget_currency'>;
  /** The people on the account, to name the ones on this flight. */
  travelers: readonly Traveler[];
  airports: AirportIndex | null;
  /** The status a press moves to. */
  next: BookingStatus;
  onStep: () => void;
  /** Opens the sheet that changes who is on the flight. */
  onWho: () => void;
}) {
  const timeMissing = flightState(flight) === 'time-unknown';
  const status = <FlightStatus flight={flight} />;
  const facts = [flight.vendor || 'Airline not set', flight.confirmation, fmtDate(flightDate(flight))];
  return (
    <article className="flight-card" aria-label={flight.title}>
      <header>
        <span className="flight-mark" aria-hidden="true">{flight.segments?.[0]?.carrier || <Icon.Plane />}</span>
        <div className="flight-name">
          <h5><Link id={`flight-${flight.id}`} to={to} aria-current={open || undefined}>{flight.title}</Link></h5>
          <p>{facts.filter(Boolean).join(' · ')}</p>
        </div>
        {timeMissing ? status : (
          <button className="flight-status" onClick={onStep} aria-label={`Set ${flight.title} to ${next}`} title={`Set to ${next}`}>{status}</button>
        )}
      </header>
      <FlightSegments segments={flight.segments} airports={airports} />
      <footer>
        <WhoButton booking={flight} tripTravelers={trip.travelers} travelers={travelers} onPress={onWho} />
        <span className="flight-cost">{flight.cost ? fmtMoneyIn(flight.cost, trip.budget_currency) : 'No cost'}</span>
      </footer>
    </article>
  );
}
