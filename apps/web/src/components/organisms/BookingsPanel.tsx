import { useState } from 'react';
import { Badge, Button } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { fmtMoneyIn } from '../../lib/currency';
import { groupByLeg } from '../../lib/flights';
import { fmtDate } from '../../lib/utils';
import type { Booking, BookingSource, BookingStatus, Traveler, Trip } from '../../lib/types';
import { BOOKING_ICONS, Icon } from '../atoms/Icon';
import { EmptyState } from '../molecules/EmptyState';
import { FilterChips } from '../molecules/FilterChips';
import { FlightCard } from '../molecules/FlightCard';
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

function nextBookingStatus(status: BookingStatus): BookingStatus {
  if (status === 'todo') return 'pending';
  if (status === 'pending') return 'done';
  return 'todo';
}

/**
 * A trip's bookings, filterable by category and by source: flights first,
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
  const [categoryFilter, setCategoryFilter] = useState<'all' | Booking['category']>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | BookingSource>('all');
  const [adding, setAdding] = useState(false);
  const airports = useAirports(bookings.some((booking) => Boolean(booking.segments?.length)));

  const visibleBookings = bookings.filter((booking) => {
    if (categoryFilter !== 'all' && booking.category !== categoryFilter) return false;
    if (sourceFilter !== 'all' && booking.source !== sourceFilter) return false;
    return true;
  });

  const categories = Array.from(new Set(bookings.map((booking) => booking.category)));
  const sources = Array.from(new Set(bookings.map((booking) => booking.source).filter(Boolean))) as BookingSource[];

  const legs = groupByLeg(bookings.filter((booking) => booking.category === 'flight'), trip, airports, (flight) => visibleBookings.includes(flight));
  const others = visibleBookings.filter((booking) => booking.category !== 'flight');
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
          <p>Toggle booking progress and filter by category or source.</p>
        </div>
        {add}
      </div>
      <div className="filter-row">
        <FilterChips
          label="Filter by category"
          value={categoryFilter}
          onChange={setCategoryFilter}
          choices={[{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c }))]}
        />
        <FilterChips
          label="Filter by source"
          value={sourceFilter}
          onChange={setSourceFilter}
          choices={[{ value: 'all', label: 'All sources' }, ...sources.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))]}
        />
      </div>
      {!visibleBookings.length && <p className="bookings-none">No bookings match these filters.</p>}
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
                  <code className="booking-code">{booking.confirmation ?? '—'}</code>
                  <div className="booking-cost">{booking.cost != null ? fmtMoneyIn(booking.cost, trip.budget_currency) : '—'}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {editor}
    </section>
  );
}
