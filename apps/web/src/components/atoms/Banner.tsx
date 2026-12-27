import type { ReactNode } from 'react';
import { Button } from '@q-labs/cobalt';

/**
 * A line that says something happened, with a button or two. An `error`
 * banner is an alert, so a screen reader reads it out the moment it appears; a
 * `notice` is a polite status. It is what an action that did not save shows
 * where the action was taken (#73). Cobalt has no banner yet (Q-Labs/cobalt#41),
 * so this is local, and `cobalt-usage.test.ts` points at it as the place to swap.
 */
export function Banner({ tone, children, action, otherAction }: {
  tone: 'error' | 'notice';
  children: ReactNode;
  action?: { label: string; onClick: () => void };
  otherAction?: { label: string; onClick: () => void };
}) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="banner-text">{children}</span>
      {action && <Button variant="ghost" onClick={action.onClick}>{action.label}</Button>}
      {otherAction && <Button variant="ghost" onClick={otherAction.onClick}>{otherAction.label}</Button>}
    </div>
  );
}
