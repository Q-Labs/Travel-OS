import { useOnline } from '../../app/useOnline';

/**
 * A bar across the top that appears once when the browser goes offline and goes
 * when it is back. What is on screen stays readable and nothing is hidden: the
 * bar only says that a change made now will not be saved. Whether an action
 * worked is still told by the action itself, never by this bar (decision 0010).
 * The status region stays in the page while online, empty, so that a screen
 * reader announces the bar when it appears.
 */
export function OfflineBar() {
  const online = useOnline();
  return (
    <div className="offline-region" role="status">
      {!online && (
        <div className="offline-bar">
          You&rsquo;re offline. You can read what is here, but changes will not be saved until the connection is back.
        </div>
      )}
    </div>
  );
}
