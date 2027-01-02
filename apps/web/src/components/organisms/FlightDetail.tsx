import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Banner, Button } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { travelersOn } from '../../lib/bookings';
import { fmtMoneyIn } from '../../lib/currency';
import { flightDate, flightState, formatDuration, journeyMinutes } from '../../lib/flights';
import { fmtDate } from '../../lib/utils';
import type { Booking, Traveler, Trip } from '../../lib/types';
import { Icon } from '../atoms/Icon';
import { FlightSegments } from '../molecules/FlightSegments';
import { FlightStatus } from '../molecules/FlightStatus';
import { BookingTravelersSheet } from './BookingTravelersSheet';
import { FlightEditor } from './FlightEditor';

/** One titled block of the page, with a button beside the title and a line under the content. */
function Block({ title, action, foot, children }: { title: string; action?: ReactNode; foot?: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <section className="flight-block" aria-labelledby={id}>
      <header><h4 id={id}>{title}</h4>{action}</header>
      {children}
      {foot && <p className="flight-foot">{foot}</p>}
    </section>
  );
}

/**
 * Everything about one flight (#79): each segment with its local times, the
 * connections, how long it takes in all, the confirmation code, the cost and who
 * is on it. A missing time is said, never guessed. The flight is edited from here.
 */
export function FlightDetail({ flight, trip, travelers }: { flight: Booking; trip: Trip; travelers: readonly Traveler[] }) {
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const airports = useAirports(Boolean(flight.segments?.length));
  // Opening a flight is a change of page: focus goes to its title, so a screen reader starts there.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [flight.id]);

  const state = flightState(flight);
  const segments = flight.segments ?? [];
  const count = `${segments.length} segment${segments.length === 1 ? '' : 's'}`;
  const minutes = journeyMinutes(segments);
  const total = {
    'no-segments': null,
    'time-unknown': 'The total needs every departure and arrival time.',
    complete: minutes === null ? count : `${formatDuration(minutes)} in all · ${count}`,
  }[state];
  const on = travelersOn(flight, trip.travelers);
  const edit = () => setEditing(true);

  return (
    <article className="flight-detail" aria-label={flight.title}>
      <Link className="flight-back" to={`/app/trip/${trip.id}`}><Icon.ChevronLeft /> All bookings</Link>
      <div className="flight-title">
        <span className="flight-mark" aria-hidden="true">{segments[0]?.carrier || <Icon.Plane />}</span>
        <div className="flight-name">
          <h3 ref={title} tabIndex={-1}>{flight.title}</h3>
          <p>{[flight.vendor || 'Airline not set', fmtDate(flightDate(flight))].filter(Boolean).join(' · ')}</p>
        </div>
        <FlightStatus flight={flight} />
      </div>
      {state === 'time-unknown' && (
        <Banner tone="warning" title="A time is missing" action={<Button type="button" size="sm" onClick={edit}>Add the time</Button>}>
          Nothing here is guessed. Add it to see how long the flight takes.
        </Banner>
      )}
      <Block
        title="Segments"
        foot={total}
        action={state === 'no-segments'
          ? <Button type="button" size="sm" onClick={edit}>Add segments</Button>
          : <Button type="button" variant="ghost" size="sm" onClick={edit}>Edit</Button>}
      >
        <FlightSegments segments={flight.segments} airports={airports} />
      </Block>
      <Block title="Booking">
        <dl>
          <div><dt>Confirmation code</dt><dd>{flight.confirmation || 'Not set'}</dd></div>
          <div><dt>Cost</dt><dd>{flight.cost ? fmtMoneyIn(flight.cost, trip.budget_currency) : 'No cost'}</dd></div>
        </dl>
      </Block>
      <Block
        title="On this flight"
        foot={on.length === trip.travelers.length ? 'Everyone on the trip.' : `${on.length} of ${trip.travelers.length} travelers.`}
        action={<Button type="button" variant="ghost" size="sm" aria-label="Change who is on this flight" onClick={() => setAssigning(true)}>Change</Button>}
      >
        <ul className="flight-people">
          {travelers.filter((t) => on.includes(t.id)).map((t) => (
            <li key={t.id}><span aria-hidden="true"><Avatar name={t.name} size="sm" /></span>{t.name}</li>
          ))}
        </ul>
      </Block>
      {assigning && <BookingTravelersSheet trip={trip} booking={flight} travelers={travelers} onClose={() => setAssigning(false)} />}
      {editing && <FlightEditor trip={trip} flight={flight} onClose={() => setEditing(false)} />}
    </article>
  );
}
