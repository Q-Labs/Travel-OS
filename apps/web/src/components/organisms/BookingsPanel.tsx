import { useState } from 'react';
import { Avatar, Badge, Button } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { travelersOn } from '../../lib/bookings';
import { fmtMoneyIn } from '../../lib/currency';
import { groupByLeg } from '../../lib/flights';
import { travelerName } from '../../lib/travelers';
import { fmtDate } from '../../lib/utils';
import type { Booking, BookingSource, BookingStatus, Traveler, Trip } from '../../lib/types';
import { BOOKING_ICONS, Icon } from '../atoms/Icon';
import { EmptyState } from '../molecules/EmptyState';
import { FilterChips } from '../molecules/FilterChips';
import { FlightCard } from '../molecules/FlightCard';
import { WhoButton } from '../molecules/WhoButton';
import { BookingTravelersSheet } from './BookingTravelersSheet';
import { FlightEditor } from './FlightEditor';

const SOURCE_LABELS: Record<BookingSource | 'unknown', string> = {
  gmail: 'Gmail',
  email: 'Email',
  manual: 'Manual',
  api: 'API',
  viator: 'Viator',
  extension: 'Extension',
  unknown: 'Unknown',
};

/** The filter's value while it shows every booking. No traveler has it for an id. */
const EVERYONE = 'everyone';

function nextBookingStatus(status: BookingStatus): BookingStatus {
  if (status === 'todo') return 'pending';
  if (status === 'pending') return 'done';
  return 'todo';
}

/**
 * A trip's bookings, filterable by who is on them: flights first,
 * grouped by leg of the trip, then everything else. Each booking has a control
 * that steps its status from to-do to pending to done and back round again.
 * Costs show in the trip's currency. Flights are added here, and each
 * links to its own view.
 */
export function BookingsPanel({
  bookings,
  trip,
  travelers,
  openFlight,
  onToggleStatus,
}: {
  bookings: Booking[];
  trip: Trip;
  /** The people on the account, to name the ones on each flight. */
  travelers: readonly Traveler[];
  /** The id of the flight that is open beside the list. */
  openFlight?: string;
  onToggleStatus: (tripId: string, bookingId: string, status: BookingStatus) => void;
}) {
  const [who, setWho] = useState(EVERYONE);
  // The booking whose travelers are being changed. Only its id is kept, so the sheet saves over the booking as it is now.
  const [assigningId, setAssigning] = useState<string | null>(null);
  const assigning = bookings.find((booking) => booking.id === assigningId);
  const [adding, setAdding] = useState(false);
  const airports = useAirports(bookings.some((booking) => Boolean(booking.segments?.length)));

  const visible = who === EVERYONE ? bookings : bookings.filter((booking) => travelersOn(booking, trip.travelers).includes(who));
  const flights = visible.filter((booking) => booking.category === 'flight');
  const others = visible.filter((booking) => booking.category !== 'flight');
  const legs = groupByLeg(bookings.filter((booking) => booking.category === 'flight'), trip, airports, (flight) => flights.includes(flight));
  const counts = `${flights.length} flight${flights.length === 1 ? '' : 's'} · ${others.length} other booking${others.length === 1 ? '' : 's'}`;
  const step = (booking: Booking) => onToggleStatus(trip.id, booking.id, nextBookingStatus(booking.status));

  const add = <Button type="button" onClick={() => setAdding(true)}>Add a flight</Button>;
  const editor = adding && <FlightEditor trip={trip} onClose={() => setAdding(false)} />;

  if (!bookings.length) {
    return (
      <section className="trip-card bookings-panel">
        <h3 className="sr-only">Bookings</h3>
        <EmptyState title="No bookings yet" body="Flights, stays and everything else you book for this trip show here.">{add}</EmptyState>
        {editor}
      </section>
    );
  }

  return (
    <section className="trip-card bookings-panel">
      <div className="bookings-header">
        <div className="section-heading">
          <h3>Bookings</h3>
          <p>{who === EVERYONE ? counts : `${counts} with ${travelerName(travelers, who)} on them`}</p>
        </div>
        {add}
      </div>
      {trip.travelers.length > 1 && (
        <div className="filter-row">
          <FilterChips
            label="Filter by traveler"
            value={who}
            onChange={setWho}
            choices={[
              { value: EVERYONE, label: 'Everyone' },
              ...trip.travelers.map((id) => {
                const label = travelerName(travelers, id);
                return { value: id, label, mark: <Avatar name={label} size="sm" aria-hidden="true" /> };
              }),
            ]}
          />
        </div>
      )}
      {!visible.length && <p className="bookings-none">{travelerName(travelers, who)} is on no bookings yet.</p>}
      {legs.map((leg) => (
        <section key={leg.key} className="flight-leg">
          <h4>{leg.title}{leg.date && ` · ${fmtDate(leg.date, { weekday: 'short', month: 'short', day: 'numeric' })}`}</h4>
          {leg.flights.map((flight) => (
            <FlightCard
              key={flight.id}
              to={`/app/trip/${trip.id}/flight/${flight.id}`}
              open={flight.id === openFlight}
              flight={flight}
              trip={trip}
              travelers={travelers}
              airports={airports}
              next={nextBookingStatus(flight.status)}
              onStep={() => step(flight)}
              onWho={() => setAssigning(flight.id)}
            />
          ))}
        </section>
      ))}
      {others.length > 0 && (
        <section className="flight-leg">
          <h4>Other bookings ({others.length})</h4>
          <div className="booking-table">
            <div className="booking-table-head">
              <span>Status</span>
              <span>Booking</span>
              <span>Vendor</span>
              <span>Travelers</span>
              <span>Confirmation</span>
              <span>Cost</span>
            </div>
            {others.map((booking) => {
              const BookingIcon = BOOKING_ICONS[booking.category];
              const next = nextBookingStatus(booking.status);
              return (
                <div className="booking-row" key={booking.id}>
                  <button
                    className={`booking-status booking-status-${booking.status}`}
                    onClick={() => step(booking)}
                    aria-label={`Set ${booking.title} to ${next}`}
                  >
                    {booking.status === 'done' ? <Icon.Check /> : booking.status === 'pending' ? <Icon.Clock /> : null}
                  </button>
                  <div className="booking-primary">
                    <div className="booking-title"><BookingIcon /> {booking.title}</div>
                    <div className="booking-subtitle">
                      {booking.travel_date ? fmtDate(booking.travel_date, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date TBD'}
                    </div>
                  </div>
                  <div className="booking-secondary">
                    <span>{booking.vendor ?? 'Unassigned'}</span>
                    <Badge>{SOURCE_LABELS[booking.source ?? 'unknown']}</Badge>
                  </div>
                  <WhoButton booking={booking} tripTravelers={trip.travelers} travelers={travelers} onPress={() => setAssigning(booking.id)} />
                  <code className="booking-code">{booking.confirmation ?? '—'}</code>
                  <div className="booking-cost">{booking.cost != null ? fmtMoneyIn(booking.cost, trip.budget_currency) : '—'}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {editor}
      {assigning && <BookingTravelersSheet trip={trip} booking={assigning} travelers={travelers} onClose={() => setAssigning(null)} />}
    </section>
  );
}
