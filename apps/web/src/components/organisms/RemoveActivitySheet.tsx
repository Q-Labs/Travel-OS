import { Banner, Button, Modal } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { useSubmit } from '../../app/useSubmit';
import type { Activity } from '../../lib/types';
import { fmtDate } from '../../lib/utils';

/** Asks before something is taken off a day (#262), starting on the button that keeps it. When that does not go through it stays open and says why. */
export function RemoveActivitySheet({ tripId, date, activity, onKeep, onRemoved }: {
  tripId: string;
  date: string;
  activity: Activity;
  onKeep: () => void;
  onRemoved: () => void;
}) {
  const { changeActivity, notify } = useApp();
  const removing = useSubmit(
    () => changeActivity(tripId, date, activity, null),
    () => {
      onRemoved();
      notify('Removed.');
    },
  );
  return (
    <Modal
      open
      variant="responsive"
      title="Remove this from the day?"
      onClose={onKeep}
      footer={
        <>
          <Button variant="ghost" autoFocus onClick={onKeep}>Keep it</Button>
          <Button disabled={removing.pending} onClick={() => void removing.submit()}>{removing.pending ? 'Removing…' : 'Remove'}</Button>
        </>
      }
    >
      <div className="sheet-form">
        <p>{activity.title} comes off {fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}. This can’t be undone.</p>
        {removing.error && <Banner tone="danger" title={`Not removed. ${removing.error.message}`} />}
      </div>
    </Modal>
  );
}
