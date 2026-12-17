import { useOnline } from '../../app/useOnline';

/**
 * A bar across the top that appears once when the browser goes offline and goes
 * when it is back. What is on screen stays readable and nothing is hidden: the
 * bar only says that a change made now will not be saved. Whether an action
 * worked is still told by the action itself, never by this bar (decision 0010).
 */
export function OfflineBar() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="offline-bar" role="status">
      You&rsquo;re offline. You can read what is here, but changes will not be saved until the connection is back.
    </div>
  );
}
