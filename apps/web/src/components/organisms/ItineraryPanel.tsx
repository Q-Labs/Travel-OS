import { useState } from 'react';
import { Button, SegmentedControl } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { isoDate } from '../../lib/clock';
import { dayItems, tripDays } from '../../lib/itinerary';
import type { Activity, Traveler, Trip, TripDetail } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { Icon } from '../atoms/Icon';
import { DayTimeline } from '../molecules/DayTimeline';
import { EmptyState } from '../molecules/EmptyState';
import { ActivitySheet } from './ActivitySheet';
import { ArrivalsPanel } from './ArrivalsPanel';

type View = 'days' | 'arrivals';
const VIEWS: { value: View; label: string }[] = [{ value: 'days', label: 'Days' }, { value: 'arrivals', label: 'Arrivals' }];

/**
 * The Itinerary tab: one day at a time in true time order (#82), or who lands
 * when (#81). It opens on today during the trip, and on the first day otherwise.
 * What can't be placed in the order is under its own heading.
 */
export function ItineraryPanel({ trip, detail, travelers, today }: {
  trip: Trip;
  detail: Pick<TripDetail, 'itinerary' | 'bookings'>;
  /** The people on the account, to name the ones on each booking. */
  travelers: readonly Traveler[];
  today: Date;
}) {
  const [view, setView] = useState<View>('days');
  const [picked, setPicked] = useState(() => isoDate(today));
  /** The sheet that is open: empty to add, or holding what is being changed. */
  const [sheet, setSheet] = useState<{ activity?: Activity } | null>(null);
  const { itinerary, bookings } = detail;
  const airports = useAirports(bookings.some((booking) => Boolean(booking.segments?.length)));
  const days = tripDays(trip, itinerary, bookings);
  const index = Math.max(0, days.findIndex((d) => d.date === picked));

  const dayView = () => {
    if (!days.length) return <EmptyState title="No days yet" body="Give the trip its dates, or add a flight, and its days show here." />;
    const { date, number } = days[index];
    const { timed, unplaced } = dayItems(date, itinerary, bookings, trip.travelers);
    const summary = itinerary.find((d) => d.date === date)?.summary;
    const add = <Button type="button" onClick={() => setSheet({})}>Add to this day</Button>;
    const lines = { trip, travelers, airports, onEdit: (activity: Activity) => setSheet({ activity }) };
    return (
      <>
        <div className="day-nav">
          <Button variant="ghost" aria-label="Previous day" disabled={index === 0} onClick={() => setPicked(days[index - 1].date)}><Icon.ChevronLeft aria-hidden="true" /></Button>
          <div aria-live="polite">
            <h4>{fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}</h4>
            <p>{[number && `Day ${number} of ${days.filter((d) => d.number).length}`, summary].filter(Boolean).join(' · ')}</p>
          </div>
          <Button variant="ghost" aria-label="Next day" disabled={index === days.length - 1} onClick={() => setPicked(days[index + 1].date)}><Icon.ChevronRight aria-hidden="true" /></Button>
        </div>
        {timed.length > 0 && <DayTimeline items={timed} {...lines} />}
        {unplaced.length > 0 && (
          <section className="day-unplaced" aria-label="Not placed in the order">
            <h5>Not placed in the order</h5>
            <DayTimeline items={unplaced} {...lines} />
            <p>These have no time, or it isn’t clear which time zone it is in. We never guess where they go.</p>
          </section>
        )}
        {timed.length || unplaced.length
          ? <div className="day-add">{add}</div>
          : <EmptyState title="Nothing planned for this day" body="Flights and bookings show here on their own. Add anything else by hand.">{add}</EmptyState>}
        {sheet && <ActivitySheet tripId={trip.id} date={date} activity={sheet.activity} onClose={() => setSheet(null)} />}
      </>
    );
  };

  return (
    <section className="trip-card">
      <div className="section-heading">
        <h3>Itinerary</h3>
        <p>{view === 'days' ? 'Each day in the order it happens, in local time.' : 'Who lands when, and who can share a transfer.'}</p>
      </div>
      <SegmentedControl
        aria-label="Itinerary view" className="segments itinerary-views" options={VIEWS} value={view}
        onChange={(next) => setView(next as View)} // only ever one of VIEWS
      />
      {view === 'arrivals' ? <ArrivalsPanel trip={trip} bookings={bookings} travelers={travelers} /> : dayView()}
    </section>
  );
}
