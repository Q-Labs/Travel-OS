import { useState } from 'react';
import { Avatar, Button } from '@q-labs/cobalt';
import { fmtMoneyExact, fromMinor } from '../../lib/currency';
import type { Ledger, SuggestedPayment } from '../../lib/ledger';
import { travelerName } from '../../lib/travelers';
import type { Settlement, Traveler } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { BalanceRow } from '../molecules/BalanceRow';
import { EmptyState } from '../molecules/EmptyState';

/** The avatars of a payment, from one to the other. The sentence beside them says the same, so they are not read out. */
function FromTo({ from, to }: { from: string; to: string }) {
  return (
    <span className="from-to" aria-hidden="true">
      <Avatar name={from} size="sm" />→<Avatar name={to} size="sm" />
    </span>
  );
}

/**
 * Who owes whom on a trip (#97): the payments that would settle it, each
 * traveler's balance with the expenses behind it, and the payments recorded so
 * far. Marking one as paid only writes it down: nothing here moves money.
 */
export function BalancesPanel({ ledger, payments, travelers, busy, compact = false, onPaid, onUndo, onAdd }: {
  ledger: Ledger;
  /** The payments already recorded on this trip. */
  payments: readonly Settlement[];
  travelers: readonly Traveler[];
  /** True while a payment is being recorded or undone. */
  busy: boolean;
  /** Beside the expenses: one column, and no list of past payments. */
  compact?: boolean;
  onPaid: (payment: SuggestedPayment) => void;
  onUndo: (payment: Settlement) => void;
  onAdd: () => void;
}) {
  const [open, setOpen] = useState<readonly string[]>([]);
  const { currency, balances } = ledger;
  const money = (units: number) => fmtMoneyExact(fromMinor(units, currency), currency);
  const name = (id: string) => travelerName(travelers, id);

  if (payments.length === 0 && balances.every((b) => b.lines.length === 0)) {
    return (
      <div className="trip-card">
        <EmptyState title="Nothing to balance yet" body="Balances appear once there is an expense with a split.">
          <Button onClick={onAdd}>Add expense</Button>
        </EmptyState>
      </div>
    );
  }

  const toggle = (id: string) => setOpen((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  return (
    <div className={compact ? 'ledger-stack' : 'balances-grid'}>
      <div className="ledger-stack">
        <section className="ledger-card" aria-label="Who owes whom">
          <h3 className="ledger-card-head">Who owes whom</h3>
          {ledger.payments.length === 0 ? (
            <EmptyState title="Everyone is square" body="No payments are needed." />
          ) : (
            <ul className="ledger-list">
              {ledger.payments.map((p) => {
                const sentence = `${name(p.from)} pays ${name(p.to)}`;
                return (
                  <li key={`${p.from}-${p.to}`} className="payment-row">
                    <FromTo from={name(p.from)} to={name(p.to)} />
                    <span className="payment-what">
                      <span className="expense-title">{sentence}</span>
                      <span className="expense-amount">{money(p.amount)}</span>
                    </span>
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={`Mark as paid: ${sentence}`} onClick={() => onPaid(p)}>Mark as paid</Button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="ledger-card-foot">A record only. Airtight never moves money.</p>
        </section>
        {!compact && payments.length > 0 && (
          <section className="ledger-card" aria-label="Payments recorded">
            <h3 className="ledger-card-head">Payments recorded</h3>
            <ul className="ledger-list">
              {payments.map((p) => {
                const sentence = `${name(p.from_traveler)} paid ${name(p.to_traveler)}`;
                return (
                  <li key={p.id} className="payment-row">
                    <span className="payment-what">
                      <span className="expense-title">{sentence}</span>
                      <span className="expense-meta">Recorded {fmtDate(p.paid_on)}</span>
                    </span>
                    <span className="expense-amount">{fmtMoneyExact(p.amount, p.currency)}</span>
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={`Undo: ${sentence}`} onClick={() => onUndo(p)}>Undo</Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
      <section className="ledger-card" aria-label={compact ? 'Each balance' : 'Balances'}>
        <h3 className="ledger-card-head">Balances</h3>
        <ul className="ledger-list">
          {balances.map((b) => (
            <li key={b.id}>
              <BalanceRow balance={b} name={name(b.id)} currency={currency} open={open.includes(b.id)} onToggle={() => toggle(b.id)} />
            </li>
          ))}
        </ul>
        <p className="ledger-card-foot">Net is paid minus share, plus or minus recorded payments. Open a row to check the lines.</p>
      </section>
    </div>
  );
}
