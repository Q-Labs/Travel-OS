import type { ReactNode } from 'react';

/** A centred title and a line of text for a list or column that has nothing in it, with any buttons that would change that as `children`. */
export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--ink-3)' }}>
      <div style={{ fontFamily: 'var(--font-display)', fontStyle: 'normal', fontSize: 26, color: 'var(--ink-2)' }}>
        {title}
      </div>
      <div style={{ marginTop: 6, fontSize: 13 }}>{body}</div>
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}
