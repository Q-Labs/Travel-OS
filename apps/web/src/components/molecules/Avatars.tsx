import { Avatar } from '@q-labs/cobalt';
import type { Traveler } from '../../lib/types';

/** A row of traveler avatars for the given ids, up to `max` of them, with a `+n` for the rest. Ids that match no traveler on the account are skipped. */
export function Avatars({ ids, travelers, max = 4 }: { ids: string[]; travelers: readonly Traveler[]; max?: number }) {
  const items = ids.map((id) => travelers.find((t) => t.id === id)).filter((t): t is Traveler => Boolean(t));
  const shown = items.slice(0, max);
  const hidden = items.length - shown.length;
  return (
    <div className="tcard-avatars">
      {shown.map((p) => (
        <Avatar key={p.id} name={p.name} size="sm" title={p.name} />
      ))}
      {hidden > 0 && <span className="avatar-more">+{hidden}</span>}
    </div>
  );
}
