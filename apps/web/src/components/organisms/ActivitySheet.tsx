import { useId, useState } from 'react';
import { Banner, Button, Input, Modal } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import type { Activity } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { Field } from '../molecules/Field';
import { RemoveActivitySheet } from './RemoveActivitySheet';

/** The sheet that adds something to one day of the itinerary (#82), or changes or removes what is there (#262). Only what it is has to be given. A save that does not go through keeps everything typed. */
export function ActivitySheet({ tripId, date, activity, onClose }: {
  tripId: string;
  date: string;
  /** What is being changed. Without it the sheet adds something new. */
  activity?: Activity;
  onClose: () => void;
}) {
  const { addActivity, changeActivity, notify } = useApp();
  const formId = useId();
  const [title, setTitle] = useState(activity?.title ?? '');
  const [time, setTime] = useState(activity?.time ?? '');
  const [location, setLocation] = useState(activity?.location ?? '');
  const [removing, setRemoving] = useState(false);
  const [asked, setAsked] = useState(false);
  const error = asked && !title.trim() ? 'Say what it is.' : null;

  const saving = useSubmit(
    () => {
      // What the sheet does not show, such as a cost, is kept as it was.
      const now: Activity = { ...activity, title: title.trim(), time, location: location.trim() };
      if (!now.time) delete now.time;
      if (!now.location) delete now.location;
      return activity ? changeActivity(tripId, date, activity, now) : addActivity(tripId, date, now);
    },
    () => {
      onClose();
      notify('Saved.');
    },
  );
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (title.trim()) void saving.submit();
    else {
      setAsked(true);
      (e.currentTarget.elements[0] as HTMLInputElement).focus(); // the name is the first field
    }
  };

  return (
    <>
      <Modal
        open
        variant="responsive"
        title={`${activity ? 'Edit' : 'Add to'} ${fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}`}
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" form={formId} disabled={saving.pending}>{saving.pending ? 'Saving…' : 'Save'}</Button>
          </>
        }
      >
        <form id={formId} className="sheet-form" noValidate onSubmit={save}>
          <Field id="activity-title" label="What" error={error}>
            <Input
              id="activity-title" autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)}
              aria-required aria-invalid={error !== null} aria-describedby={error ? 'activity-title-error' : undefined}
            />
          </Field>
          <Field id="activity-time" label="Time" hint="Optional. The local time where you are then.">
            <Input id="activity-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-describedby="activity-time-hint" />
          </Field>
          <Field id="activity-location" label="Where" hint="Optional.">
            <Input id="activity-location" autoComplete="off" value={location} onChange={(e) => setLocation(e.target.value)} aria-describedby="activity-location-hint" />
          </Field>
          {activity && (
            <div>
              <Button type="button" variant="ghost" disabled={saving.pending} onClick={() => setRemoving(true)}>Remove from this day</Button>
            </div>
          )}
          {saving.error && <Banner tone="danger" title={notSavedMessage(saving.error)} />}
        </form>
      </Modal>
      {/* Over the form, not in place of it, so Keep it goes back to everything typed. */}
      {removing && activity && <RemoveActivitySheet tripId={tripId} date={date} activity={activity} onKeep={() => setRemoving(false)} onRemoved={onClose} />}
    </>
  );
}
