import { useId, useState } from 'react';
import { Avatar, Banner, Button, Checkbox, Modal } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { travelersOn, travelersToOffer, travelersToStore } from '../../lib/bookings';
import { travelerName } from '../../lib/travelers';
import type { Booking, Traveler, Trip } from '../../lib/types';

/**
 * The sheet that says who a booking is for, whatever kind it is (#78). It opens
 * with the current travelers ticked. Closing it changes nothing, and a save that
 * does not go through leaves the ticks as they are. With `onApply`, for a booking
 * that is not on the trip yet (#84), it hands the travelers over and saves nothing.
 */
export function BookingTravelersSheet({ trip, booking, travelers, onApply, onClose }: {
  trip: Trip;
  booking: Booking;
  /** The people on the account, to name the ones who can be picked. */
  travelers: readonly Traveler[];
  onApply?: (travelers: string[] | undefined) => void;
  onClose: () => void;
}) {
  const { saveBookings, notify } = useApp();
  const formId = useId();
  const people = travelersToOffer(booking, trip.travelers, travelers);
  const [picked, setPicked] = useState<readonly string[]>(() => travelersOn(booking, trip.travelers));
  const [nobody, setNobody] = useState(false);
  const everyone = people.every((id) => picked.includes(id));
  const pick = (next: readonly string[]) => {
    setPicked(next);
    setNobody(false);
  };

  const saving = useSubmit(
    () => saveBookings(trip.id, [{ ...booking, travelers: travelersToStore(picked, trip.travelers) }]),
    () => {
      onClose();
      notify('Saved.');
    },
  );
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (picked.length === 0) setNobody(true);
    else if (onApply) {
      onApply(travelersToStore(picked, trip.travelers));
      onClose();
    }
    else void saving.submit();
  };

  return (
    <Modal
      open
      variant="responsive"
      title="Who is on this booking?"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} disabled={saving.pending}>{saving.pending ? 'Saving…' : onApply ? 'Done' : 'Save'}</Button>
        </>
      }
    >
      <form id={formId} className="sheet-form" noValidate onSubmit={save}>
        <p>{booking.title}</p>
        <fieldset className="who-list">
          <legend className="sr-only">Travelers</legend>
          <div className="split-row">
            <Checkbox className="split-who" checked={everyone} onChange={() => pick(everyone ? [] : people)} label="Everyone" />
          </div>
          {people.map((id) => {
            const name = travelerName(travelers, id);
            return (
              <div key={id} className="split-row">
                <Checkbox
                  className="split-who"
                  checked={picked.includes(id)}
                  onChange={() => pick(people.filter((p) => (p === id ? !picked.includes(p) : picked.includes(p))))}
                  label={<span className="split-name"><Avatar name={name} size="sm" aria-hidden="true" />{name}</span>}
                />
              </div>
            );
          })}
        </fieldset>
        {nobody && <p className="field-error" role="alert">Pick at least one traveler.</p>}
        {saving.error && <Banner tone="danger" title={notSavedMessage(saving.error)} />}
      </form>
    </Modal>
  );
}
