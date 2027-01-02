import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banner } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { arrivalsOf, transferFor, type ArrivalPoint } from '../../lib/arrivals';
import { cityOf, formatDuration } from '../../lib/flights';
import type { Booking, Traveler, Trip } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { ArrivalGroup } from '../molecules/ArrivalGroup';
import { ArrivalTimeline } from '../molecules/ArrivalTimeline';
import { EmptyState } from '../molecules/EmptyState';
import { FilterChips } from '../molecules/FilterChips';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Who lands when (#81): one arrival point of the trip at a time, its landings
 * grouped into windows that could share a transfer. A flight whose landing time
 * is not known is named, never placed on a guess.
 */
export function ArrivalsPanel({ trip, bookings, travelers }: {
  trip: Trip;
  bookings: readonly Booking[];
  /** The people on the account, to name the ones who land. */
  travelers: readonly Traveler[];
}) {
  const { points, untimed } = arrivalsOf(bookings, trip.travelers);
  const airports = useAirports(points.length > 0);
  const [picked, setPicked] = useState('');
  const point = points.find((p) => p.key === picked) ?? (points[0] as ArrivalPoint | undefined);

  const missing = untimed.length > 0 && (
    <div className="arrivals-missing">
      <Banner tone="warning" title="Not shown: no landing time">
        {untimed.map((flight, i) => (
          <Fragment key={flight.id}>{i > 0 && ', '}<Link to={`/app/trip/${trip.id}/flight/${flight.id}`}>{flight.title}</Link></Fragment>
        ))}
      </Banner>
    </div>
  );
  if (!point) {
    return (
      <div className="arrivals">
        {missing}
        <EmptyState title="No arrival times yet" body="Arrivals show once a flight on this trip has its times." />
      </div>
    );
  }

  const landings = point.windows.flatMap((w) => w.landings);
  const people = new Set(landings.flatMap((l) => l.travelers));
  return (
    <div className="arrivals">
      {points.length > 1 && (
        <FilterChips
          label="Arrival point"
          value={point.key}
          onChange={setPicked}
          choices={points.map((p) => ({ value: p.key, label: `${cityOf(p.airport, airports)} · ${fmtDate(p.date, { weekday: 'short', month: 'short', day: 'numeric' })}` }))}
        />
      )}
      <p className="arrivals-summary">{count(people.size, 'traveler')} on {count(landings.length, 'flight')}, in {count(point.windows.length, 'arrival window')}.</p>
      {missing}
      <ArrivalTimeline windows={point.windows} travelers={travelers} />
      {point.windows.map((window) => (
        <Fragment key={window.landings[0].at}>
          {window.gapMinutes !== null && <p className="arrival-gap">{formatDuration(window.gapMinutes)} later</p>}
          <ArrivalGroup window={window} transfer={transferFor(window, bookings, trip.travelers)} trip={trip} travelers={travelers} airports={airports} />
        </Fragment>
      ))}
    </div>
  );
}
