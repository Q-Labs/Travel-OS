import { useState } from 'react';
import { Button, Input } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { newId } from '../../lib/ids';
import { validateTravelerName } from '../../lib/travelers';
import type { Traveler } from '../../lib/types';
import { Banner } from '../atoms/Banner';
import { Icon } from '../atoms/Icon';

const RELATIONSHIPS: { value: Traveler['relationship']; label: string }[] = [
  { value: 'spouse', label: 'Spouse or partner' },
  { value: 'child', label: 'Child' },
  { value: 'friend', label: 'Friend or relative' },
];

/**
 * The sheet that adds a traveler, or changes the name and relationship of one
 * (`traveler` given). Save with no name says "Enter a name." under the field
 * and sends nothing. If the save does not go through the sheet stays open with
 * what was typed and says why; the same button saves again, with the same id,
 * so one traveler is never added twice (#135, #73).
 */
export function TravelerSheet({ traveler, onClose }: { traveler?: Traveler; onClose: () => void }) {
  const { saveTraveler, notify } = useApp();
  // Made once, when the sheet opens, so a second press after a lost reply saves the same row.
  const [newTravelerId] = useState(() => newId('tv'));
  const editing = traveler !== undefined;
  const isSelf = traveler?.relationship === 'self';
  const [name, setName] = useState(traveler?.name ?? '');
  const [relationship, setRelationship] = useState<Traveler['relationship']>(traveler?.relationship ?? 'friend');
  const [nameError, setNameError] = useState<string | null>(null);

  const saving = useSubmit(
    () => saveTraveler({
      id: traveler?.id ?? newTravelerId,
      name: name.trim(),
      relationship: isSelf ? 'self' : relationship,
      initials: '',
    }),
    () => {
      onClose();
      notify('Saved.');
    },
  );

  const save = () => {
    const problem = validateTravelerName(name);
    setNameError(problem);
    if (!problem) void saving.submit();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="traveler-sheet-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <h2 id="traveler-sheet-title">{editing ? 'Edit traveler' : 'Add a traveler'}</h2>
            <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon.Close /></button>
          </div>
        </div>
        <div className="modal-body">
          <div className="field">
            <label htmlFor="traveler-name">Name</label>
            <Input
              id="traveler-name"
              autoFocus
              value={name}
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? 'traveler-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            {nameError && <p id="traveler-name-error" className="field-error" role="alert">{nameError}</p>}
          </div>
          {!isSelf && (
            <div className="field">
              <label htmlFor="traveler-relationship">Relationship</label>
              <select
                id="traveler-relationship"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value as Traveler['relationship'])}
              >
                {RELATIONSHIPS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
          )}
        </div>
        {saving.error && (
          <div className="sheet-error">
            <Banner tone="error">{notSavedMessage(saving.error)}</Banner>
          </div>
        )}
        <div className="modal-foot">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={saving.pending} onClick={save}>
            {saving.pending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  );
}
