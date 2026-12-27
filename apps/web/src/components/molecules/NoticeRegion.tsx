import { Toast } from '@q-labs/cobalt';

/**
 * Where the app confirms something, such as "Saved.", as a Cobalt toast at the
 * bottom of the screen. Render it always and pass null while there is nothing to
 * say: a screen reader announces a change inside a region it already knows, and
 * can miss one that arrives together with its text. So the region is the polite
 * status, and the toast in it has no role of its own. The app clears the message
 * after a few seconds.
 */
export function NoticeRegion({ message }: { message: string | null }) {
  return (
    <div className="notice-region" role="status">
      {message && <Toast variant="success" title={message} role={undefined} />}
    </div>
  );
}
