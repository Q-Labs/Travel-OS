/**
 * A short message that confirms something, such as "Saved." It sits at the
 * bottom of the screen and is a polite status, so a screen reader says it
 * without interrupting. The app removes it after a few seconds. Cobalt has no
 * toast yet (Q-Labs/cobalt#41), so this is local.
 */
export function Toast({ message }: { message: string }) {
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}
