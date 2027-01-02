import { fmtMoneyIn, HOME_CURRENCY } from '../../lib/currency';
import type { ParsedInbox } from '../../lib/types';
import { BOOKING_ICONS, Icon } from '../atoms/Icon';

/** What the parser read out of a forwarded email: its title with an icon for its kind, the cost when there is one, the dates, the confirmation code and any note. */
export function ParsedCard({ parsed }: { parsed: ParsedInbox }) {
  const ParsedIcon = BOOKING_ICONS[parsed.type] ?? Icon.MoreH;
  return (
    <div className="parsed-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <ParsedIcon />
        <strong style={{ fontSize: 13.5 }}>{parsed.title}</strong>
        {parsed.cost > 0 && (
          <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--ink-2)' }}>
            {fmtMoneyIn(parsed.cost, parsed.currency ?? HOME_CURRENCY)}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 11.5, color: 'var(--ink-3)' }}>
        <span>{parsed.dates}</span>
        {parsed.confirmation && (
          <span style={{ fontFamily: 'var(--font-mono)' }}>{parsed.confirmation}</span>
        )}
      </div>
      {parsed.note && (
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4, fontStyle: 'normal' }}>
          {parsed.note}
        </div>
      )}
    </div>
  );
}
