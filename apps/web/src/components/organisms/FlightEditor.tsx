import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Banner, Button, Input, Modal } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { loadAirports, type AirportIndex } from '../../lib/airports';
import { addConnection, addReturn, draftFlight, draftProblems, flightsFromDraft, removeSegment, type DraftProblem, type FlightDraft, type SegmentDraft } from '../../lib/flightDraft';
import { ok, type DataError } from '../../lib/result';
import type { Booking, Trip } from '../../lib/types';
import { Field } from '../molecules/Field';
import { SegmentFields } from '../molecules/SegmentFields';

const NO_AIRPORTS: DataError = { code: 'offline', message: 'The airport list didn’t load. Check your connection and try again.' };

/**
 * The sheet that adds a flight, or changes one (`flight` given): its segments,
 * and for a new flight the way back. A save with problems lists them all and
 * moves focus to the list; one that does not go through keeps everything typed,
 * and pressing Save again sends the same ids (#80). Saving waits for the airport
 * list, because without it every time would lose its zone. With `read`, the
 * flights an email held (#84), it hands them to `onApply` and saves nothing.
 */
export function FlightEditor({ trip, flight, read, onApply, onClose }: {
  trip: Trip;
  flight?: Booking;
  onClose: () => void;
} & ({ read: readonly Booking[]; onApply: (flights: Booking[]) => void } | { read?: undefined; onApply?: undefined })) {
  const { saveBookings, notify } = useApp();
  const currency = trip.budget_currency;
  const formId = useId();
  const airports = useAirports(true);
  const [draft, setDraft] = useState(() => draftFlight(read ?? flight, currency));
  // The airport list a save was last tried with. Problems show only after that, and go as they are fixed.
  const [checked, setChecked] = useState<AirportIndex | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refusals > 0) summary.current?.focus();
  }, [refusals]);

  // A save may have waited for the airport list; it sends what the form holds by then.
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; }, [draft]);
  // Closing the sheet gives up a save that is still waiting for the airport list.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => { closed.current = true; };
  }, []);

  const problems = checked ? draftProblems(draft, checked, currency) : [];
  const legends = new Map(draft.flights.flatMap(({ segments }, i) => segments.map((s, n) => [s.id, `${i === 0 ? 'Segment' : 'Return segment'} ${n + 1}`] as const)));
  /** A problem as the list says it, with the segment it is on: two segments can need the same thing. */
  const inList = ({ field, message }: DraftProblem) => [legends.get(field.slice(0, field.lastIndexOf('-'))), message].filter(Boolean).join(': ');
  const costProblem = problems.find((p) => p.field === 'flight-cost')?.message;
  const set = (change: Partial<FlightDraft>) => setDraft((d) => ({ ...d, ...change }));
  const setSegment = (id: string, change: Partial<SegmentDraft>) => setDraft((d) => ({
    ...d, flights: d.flights.map((f) => ({ ...f, segments: f.segments.map((s) => (s.id === id ? { ...s, ...change } : s)) })),
  }));

  const saving = useSubmit(
    async () => {
      const flights = flightsFromDraft(latest.current, await loadAirports(), currency, read ?? (flight && [flight]));
      if (!onApply) return saveBookings(trip.id, flights);
      onApply(flights);
      return ok(undefined);
    },
    () => {
      onClose();
      if (!onApply) notify('Saved.');
    },
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaiting(true);
    const list = await loadAirports().catch(() => null);
    if (closed.current) return;
    setWaiting(false);
    setListFailed(list === null);
    if (!list) return;
    setChecked(list);
    if (draftProblems(latest.current, list, currency).length > 0) setRefusals((n) => n + 1);
    else await saving.submit();
  };
  const busy = waiting || saving.pending;
  const error = listFailed ? NO_AIRPORTS : saving.error;

  return (
    <Modal
      open
      variant="responsive"
      className="long-sheet"
      title={read ? 'Edit details' : flight ? 'Edit flight' : 'Add a flight'}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} disabled={busy}>{busy ? 'Saving…' : read ? 'Done' : 'Save flight'}</Button>
        </>
      }
    >
      <form id={formId} className="sheet-form flight-form" noValidate onSubmit={(e) => void save(e)}>
        {problems.length > 0 && (
          <div ref={summary} tabIndex={-1} className="form-summary">
            <Banner tone="danger" title={`${problems.length === 1 ? '1 thing needs' : `${problems.length} things need`} fixing before this can be saved`}>
              <ul>{problems.map((p) => <li key={p.field}>{inList(p)}</li>)}</ul>
            </Banner>
          </div>
        )}
        {draft.flights.map(({ bookingId, segments }, i) => (
          <Fragment key={bookingId}>
            {segments.map((segment, n) => (
              <SegmentFields
                key={segment.id}
                legend={legends.get(segment.id)!} // named from this same list
                segment={segment}
                problems={problems}
                airports={airports}
                onChange={(change) => setSegment(segment.id, change)}
                onRemove={i + n > 0 ? () => setDraft((d) => removeSegment(d, segment.id)) : undefined}
              />
            ))}
          </Fragment>
        ))}
        <div className="flight-add">
          <Button type="button" variant="ghost" onClick={() => setDraft(addConnection)}>Add a connection</Button>
          {!flight && draft.flights.length === 1 && (
            <Button type="button" variant="ghost" onClick={() => setDraft(addReturn)}>Add a return flight</Button>
          )}
        </div>
        <Field id="flight-airline" label="Airline">
          <Input id="flight-airline" autoComplete="off" value={draft.airline} onChange={(e) => set({ airline: e.target.value })} />
        </Field>
        <div className="flight-booking">
          <Field id="flight-confirmation" label="Confirmation code">
            <Input id="flight-confirmation" autoComplete="off" value={draft.confirmation} onChange={(e) => set({ confirmation: e.target.value })} />
          </Field>
          <Field id="flight-cost" label={`Cost in ${currency}`} error={costProblem}>
            <Input
              id="flight-cost" className="amount-input" inputMode="decimal" autoComplete="off" placeholder="0"
              value={draft.cost} onChange={(e) => set({ cost: e.target.value })}
              aria-invalid={costProblem !== undefined} aria-describedby={costProblem && 'flight-cost-error'}
            />
          </Field>
        </div>
        {problems.length === 0 && error && <Banner tone="danger" title={notSavedMessage(error)} />}
      </form>
    </Modal>
  );
}
