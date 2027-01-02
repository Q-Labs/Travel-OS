import { useId, useState } from 'react';
import { Banner, Button, Input, Modal } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { fmtDate } from '../../lib/utils';
import { Field } from '../molecules/Field';

/** The sheet that adds something to one day of the itinerary (#82). Only what it is has to be given. A save that does not go through keeps everything typed. */
export function AddActivitySheet({ tripId, date, onClose }: { tripId: string; date: string; onClose: () => void }) {
  const { addActivity, notify } = useApp();
  const formId = useId();
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [location, setLocation] = useState('');
  const [asked, setAsked] = useState(false);
  const error = asked && !title.trim() ? 'Say what it is.' : null;

  const saving = useSubmit(
    () => addActivity(tripId, date, { title: title.trim(), ...(time && { time }), ...(location.trim() && { location: location.trim() }) }),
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
    <Modal
      open
      variant="responsive"
      title={`Add to ${fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}`}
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
        {saving.error && <Banner tone="danger" title={notSavedMessage(saving.error)} />}
      </form>
    </Modal>
  );
}
