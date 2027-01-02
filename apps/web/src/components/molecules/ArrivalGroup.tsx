import { Link } from 'react-router-dom';
import type { AirportIndex } from '../../lib/airports';
import type { ArrivalWindow } from '../../lib/arrivals';
import { travelersInWords, travelersOn } from '../../lib/bookings';
import { cityOf, formatDuration } from '../../lib/flights';
import { describeTime } from '../../lib/time';
import type { Booking, Traveler, Trip } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { Icon } from '../atoms/Icon';
import { Avatars } from './Avatars';

/**
 * One arrival window: when it starts and ends, each landing in it with who is on
 * it, and whether one transfer can cover them and is booked (#81). Times are the
 * airport's own.
 */
export function ArrivalGroup({ window: { landings, travelers: landing, spanMinutes }, transfer, trip, travelers, airports }: {
  window: ArrivalWindow;
  /** The transport booked for these people, or null when there is none. */
  transfer: Booking | null;
  trip: Pick<Trip, 'id' | 'travelers'>;
  /** The people on the account, to name the ones who land. */
  travelers: readonly Traveler[];
  airports: AirportIndex | null;
}) {
  const first = landings[0].arrives;
  const clock = (time: typeof first.arrives) => describeTime(time).text;
  const times = [...new Set([clock(first.arrives), clock(landings[landings.length - 1].arrives.arrives)])].join(' – ');
  const names = (ids: readonly string[]) => travelersInWords(ids, trip.travelers, travelers);
  const days = [...new Set(landings.map((l) => fmtDate(l.arrives.arrives!.local.slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' })))].join(' – '); // a landing has a time
  const shared = landings.length > 1;
  const who = names(landing);

  const title = shared
    ? `${landing.length} travelers land within ${formatDuration(spanMinutes)} of each other`
    : `${who} ${landing.length === 1 ? 'lands alone' : `${who === 'Everyone' ? 'lands' : 'land'} together`}.`;
  const booked = transfer && `${transfer.status === 'done' ? 'Booked' : 'Planned, not booked yet'}: ${transfer.title}${transfer.start ? ` at ${clock(transfer.start)}` : ''}, for ${names(travelersOn(transfer, trip.travelers))}.`;
  return (
    <section className="arrival-group" aria-label={times}>
      <header>
        <h4>{times}</h4>
        <p>{[first.to, cityOf(first.to, airports), days].join(' · ')}</p>
      </header>
      <ul>
        {landings.map(({ flight, arrives, from, via, travelers: on }) => {
          const { text, dayMark, dayLabel } = describeTime(arrives.arrives, { after: first.arrives });
          return <li key={arrives.id}>
            <Link to={`/app/trip/${trip.id}/flight/${flight.id}`}>
              <span className="leg-time">{text}{dayMark && <><sup aria-hidden="true">{dayMark}</sup><span className="sr-only">{dayLabel}</span></>}</span>
              <span className="arrival-who">
                <span>{names(on)}</span>
                <small>
                  {[
                    [arrives.carrier, arrives.number].filter(Boolean).join(' '),
                    `from ${cityOf(from, airports)}`,
                    via.length > 0 && `via ${via.map((code) => cityOf(code, airports)).join(', ')}`,
                  ].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span aria-hidden="true"><Avatars ids={[...on]} travelers={travelers} max={3} /></span>
              <Icon.ChevronRight aria-hidden="true" />
            </Link>
          </li>;
        })}
      </ul>
      <p className={shared ? 'arrival-note arrival-shared' : 'arrival-note'}>
        {shared && <Icon.Car aria-hidden="true" />}
        <span>
          {shared ? <><strong>{title}</strong><br />One transfer can cover them. </> : `${title} `}
          {booked ?? (shared ? 'Nothing is booked yet.' : 'No transfer is booked for this arrival.')}
        </span>
      </p>
    </section>
  );
}
