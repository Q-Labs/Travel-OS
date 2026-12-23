/**
 * A short message that confirms something, such as "Saved." It sits at the
 * bottom of the screen and is a polite status, so a screen reader says it
 * without interrupting. Render it always and pass null while there is nothing
 * to say: a screen reader announces a change inside a region it already knows,
 * and can miss one that arrives together with its text. The app clears the
 * message after a few seconds. Cobalt has no toast yet (Q-Labs/cobalt#41), so
 * this is local.
 */
export function Toast({ message }: { message: string | null }) {
  return <div role="status">{message && <div className="toast">{message}</div>}</div>;
}
