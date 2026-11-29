import { Button } from '@q-labs/cobalt';

/**
 * Says that something did not work, and why, with one button to do something
 * about it (try again, or dismiss). It is an alert, so a screen reader reads it
 * out when it appears. It is what a screen shows instead of an empty list when
 * the data could not be read.
 */
export function ErrorState({ title, body, action }: {
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div role="alert" style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--ink-3)' }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, color: 'var(--ink-2)' }}>{title}</div>
      <div style={{ marginTop: 6, fontSize: 13 }}>{body}</div>
      {action && (
        <div style={{ marginTop: 16 }}>
          <Button variant="primary" onClick={action.onClick}>{action.label}</Button>
        </div>
      )}
    </div>
  );
}
