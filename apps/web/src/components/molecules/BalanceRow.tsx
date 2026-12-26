import { useId } from 'react';
import { Avatar } from '@q-labs/cobalt';
import { fmtMoneyExact, fromMinor } from '../../lib/currency';
import type { Balance } from '../../lib/ledger';
import { Icon } from '../atoms/Icon';

/** Where a traveler stands, in a word, so it does not depend on colour. */
function standing(balance: Balance): { word: string; tone: string } {
  if (balance.net > 0) return { word: 'is owed', tone: 'owed' };
  if (balance.net < 0) return { word: 'owes', tone: 'owes' };
  return { word: balance.lines.length > 0 ? 'square' : 'not in any split', tone: 'square' };
}

/**
 * One traveler's balance: what they paid, their share, and what they are owed or
 * owe. Pressing it opens the expenses behind the figure as a table whose last
 * line is the same figure, so it can be checked by hand (#97).
 */
export function BalanceRow({ balance, name, currency, open, onToggle }: {
  balance: Balance;
  name: string;
  currency: string;
  open: boolean;
  onToggle: () => void;
}) {
  const linesId = useId();
  const money = (units: number) => fmtMoneyExact(fromMinor(units, currency), currency);
  /** A dash for nothing, so that the figures that count stand out. */
  const orDash = (units: number) => (units === 0 ? '–' : money(units));
  const { word, tone } = standing(balance);
  return (
    <>
      <button type="button" className="balance-row" aria-expanded={open} aria-controls={open ? linesId : undefined} onClick={onToggle}>
        <Avatar name={name} aria-hidden="true" />
        <span className="balance-who">
          <span className="expense-title">{name}</span>
          <span className="expense-meta">Paid {money(balance.paid)} · share {money(balance.share)}</span>
        </span>
        <span className={`balance-net balance-${tone}`}>
          <strong>{money(Math.abs(balance.net))}</strong>
          <span>{word}</span>
        </span>
        <span className="balance-chevron" aria-hidden="true"><Icon.ChevronRight /></span>
      </button>
      {open && (
        <div id={linesId} className="balance-lines">
          <table>
            <caption className="sr-only">Expenses behind {name}’s balance</caption>
            <thead>
              <tr><th scope="col">Expense</th><th scope="col">Paid</th><th scope="col">Share</th><th scope="col">Net</th></tr>
            </thead>
            <tbody>
              {balance.lines.map((l) => (
                <tr key={l.expense.id}>
                  <td>{l.expense.description}</td><td>{orDash(l.paid)}</td><td>{orDash(l.share)}</td><td>{money(l.net)}</td>
                </tr>
              ))}
              {balance.settled !== 0 && (
                <tr>
                  <td>{balance.settled > 0 ? 'Payment made' : 'Payment received'}</td><td>–</td><td>–</td><td>{money(balance.settled)}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr><th scope="row">Total</th><td>{money(balance.paid)}</td><td>{money(balance.share)}</td><td>{money(balance.net)}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
