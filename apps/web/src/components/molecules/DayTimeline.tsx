import { Link } from 'react-router-dom';
import type { AirportIndex } from '../../lib/airports';
import { travelersOn } from '../../lib/bookings';
import { fmtMoneyIn } from '../../lib/currency';
import { cityOf, formatDuration } from '../../lib/flights';
import type { DayItem } from '../../lib/itinerary';
import { describeTime } from '../../lib/time';
import type { Activity, Traveler, Trip } from '../../lib/types';
import { BOOKING_ICONS, Icon } from '../atoms/Icon';
import { Avatars } from './Avatars';

/** What an item is called, and the line under it. */
function wordsFor(item: DayItem, airports: AirportIndex | null, currency: string): [title: string, meta: string] {
  if (item.kind === 'activity') {
    const { title, location, duration, cost } = item.activity;
    return [title, [location, duration && formatDuration(duration), cost && fmtMoneyIn(cost, currency)].filter(Boolean).join(' · ') || 'Activity'];
  }
  const { booking, segment } = item;
  if (!segment) return [booking.title, [booking.vendor, 'Booking'].filter(Boolean).join(' · ')];
  const number = [segment.carrier, segment.number].filter(Boolean).join(' ') || booking.title;
  const does = item.kind === 'arrive' ? `lands in ${cityOf(segment.to, airports)}` : `departs ${cityOf(segment.from, airports)}`;
  return [`${number} ${does}`, `${segment.from} › ${segment.to}`];
}

/** A day's flights, bookings and activities down one line, in the order given (#82). Each shows its local time and zone, or a dash when it has none. A flight leads to its own view, and an activity opens to be changed (#262). */
export function DayTimeline({ items, trip, travelers, airports, onEdit }: {
  items: readonly DayItem[];
  trip: Pick<Trip, 'id' | 'travelers' | 'budget_currency'>;
  /** The people on the account, to name the ones on each booking. */
  travelers: readonly Traveler[];
  airports: AirportIndex | null;
  onEdit: (activity: Activity) => void;
}) {
  return (
    <ol className="day-timeline">
      {items.map((item) => {
        const time = describeTime(item.time);
        const written = time.known ? time.text : item.activity?.time;
        const [title, meta] = wordsFor(item, airports, trip.budget_currency);
        const flight = item.booking?.category === 'flight';
        const ItemIcon = item.booking ? BOOKING_ICONS[item.booking.category] : Icon.Map;
        const body = (
          <>
            <ItemIcon aria-hidden="true" />
            <span className="day-item-words"><span>{title}</span><small>{meta}</small></span>
            {item.booking && <span aria-hidden="true"><Avatars ids={[...travelersOn(item.booking, trip.travelers)]} travelers={travelers} max={3} /></span>}
          </>
        );
        return (
          <li key={item.key} className={flight ? 'day-item is-flight' : 'day-item'}>
            <span className="day-item-time">
              {written ?? <><span className="sr-only">No time set</span><span aria-hidden="true">–</span></>}
              {time.zone && <small>{time.zone}</small>}
            </span>
            {flight && <Link className="day-item-body" to={`/app/trip/${trip.id}/flight/${item.booking!.id}`}>{body}</Link>}
            {item.booking && !flight && <div className="day-item-body">{body}</div>}
            {item.activity && <button type="button" className="day-item-body" aria-label={`Edit ${title}`} onClick={() => onEdit(item.activity)}>{body}<Icon.ChevronRight aria-hidden="true" /></button>}
          </li>
        );
      })}
    </ol>
  );
}
