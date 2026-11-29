import { Badge } from '@q-labs/cobalt';

/**
 * The label that is always on screen in a demo build, so nobody takes the
 * sample trips for their own. It sits in the corner and lets clicks through to
 * whatever is under it.
 */
export function DemoBadge() {
  return (
    <div
      role="status"
      style={{ position: 'fixed', right: 12, bottom: 12, zIndex: 1000, pointerEvents: 'none' }}
    >
      <Badge variant="warning">Demo data</Badge>
    </div>
  );
}
