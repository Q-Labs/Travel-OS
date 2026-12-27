import { Button } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { removalBlock, travelerUsage, unreadableBlock } from '../../lib/travelers';
import type { Traveler } from '../../lib/types';
import { Banner } from '../atoms/Banner';
import { Sheet } from '../molecules/Sheet';

/**
 * The sheet that removes a traveler. A traveler on a booking, an expense
 * or a recorded payment cannot be removed: the sheet says how many of each and offers no Remove
 * button (rule O-26). Otherwise it asks first, and says their passports and
 * entry authorisations are deleted too. A failed removal keeps the sheet open
 * with the reason and the same button to try again.
 */
export function RemoveTravelerSheet({ traveler, onClose }: { traveler: Traveler; onClose: () => void }) {
  const { trips, tripDetails, expenses, settlements, unreadableDetails, removeTraveler, notify } = useApp();
  const unreadable = unreadableBlock(traveler.name, unreadableDetails);
  const block = unreadable ?? removalBlock(traveler.name, travelerUsage(traveler.id, { trips, details: tripDetails, expenses, settlements }));
  const removing = useSubmit(
    () => removeTraveler(traveler.id),
    () => {
      onClose();
      notify('Removed.');
    },
  );

  return (
    <Sheet title={block ? `Cannot remove ${traveler.name}` : `Remove ${traveler.name}?`} onClose={onClose}>
      <div className="modal-body">
        {block ? (
          <p>{unreadable ?? `${block} Take them off those first.`}</p>
        ) : (
          <p>
            {traveler.name} will be taken off any trip they are on, and their passports and entry authorisations are
            deleted too. This cannot be undone.
          </p>
        )}
      </div>
      {removing.error && (
        <div className="sheet-error">
          <Banner tone="error">{notSavedMessage(removing.error)}</Banner>
        </div>
      )}
      <div className="modal-foot">
        <Button variant="ghost" data-autofocus onClick={onClose}>{block ? 'Done' : 'Cancel'}</Button>
        {!block && (
          <Button variant="primary" disabled={removing.pending} onClick={() => void removing.submit()}>
            {removing.pending ? 'Removing…' : 'Remove'}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
