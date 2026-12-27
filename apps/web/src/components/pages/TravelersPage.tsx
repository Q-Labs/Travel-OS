import { useState } from 'react';
import { Avatar, Button } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { travelerUsage } from '../../lib/travelers';
import type { Traveler } from '../../lib/types';
import { Icon } from '../atoms/Icon';
import { RemoveTravelerSheet } from '../organisms/RemoveTravelerSheet';
import { TravelerSheet } from '../organisms/TravelerSheet';

const RELATIONSHIP_LABEL: Record<Traveler['relationship'], string> = {
  self: 'You',
  spouse: 'Spouse or partner',
  child: 'Child',
  friend: 'Friend or relative',
};

/**
 * The Travelers page: everyone on the account, the account holder first and
 * marked "You", with the number of trips each is on. From here a traveler can
 * be added, renamed or removed (#135). The people are the account's own: a new
 * account lists just its holder.
 */
export function TravelersPage() {
  const { travelers, trips, tripDetails, expenses, settlements } = useApp();
  const [sheet, setSheet] = useState<
    { kind: 'add' } | { kind: 'edit'; traveler: Traveler } | { kind: 'remove'; traveler: Traveler } | null
  >(null);
  const close = () => setSheet(null);

  return (
    <div className="dashboard travelers">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0' }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 400, fontSize: 28, margin: 0 }}>
          All travelers <em style={{ fontStyle: 'normal', color: 'var(--ink-3)' }}>· {travelers.length}</em>
        </h2>
        <Button variant="primary" onClick={() => setSheet({ kind: 'add' })}>
          <Icon.Plus /> Add a traveler
        </Button>
      </div>
      <ul className="traveler-list" aria-label="Travelers">
        {travelers.map((t) => {
          const { trips: tripCount } = travelerUsage(t.id, { trips, details: tripDetails, expenses, settlements });
          return (
            <li key={t.id} className="traveler-row">
              <Avatar name={t.name} size="sm" />
              <div className="traveler-info">
                <strong>{t.name}</strong>
                <span>
                  {RELATIONSHIP_LABEL[t.relationship]} · {tripCount === 1 ? 'on 1 trip' : `on ${tripCount} trips`}
                </span>
              </div>
              <Button variant="ghost" onClick={() => setSheet({ kind: 'edit', traveler: t })}>Edit name</Button>
              {t.relationship !== 'self' && (
                <Button variant="ghost" onClick={() => setSheet({ kind: 'remove', traveler: t })}>Remove</Button>
              )}
            </li>
          );
        })}
      </ul>
      {sheet?.kind === 'add' && <TravelerSheet onClose={close} />}
      {sheet?.kind === 'edit' && <TravelerSheet traveler={sheet.traveler} onClose={close} />}
      {sheet?.kind === 'remove' && <RemoveTravelerSheet traveler={sheet.traveler} onClose={close} />}
    </div>
  );
}
