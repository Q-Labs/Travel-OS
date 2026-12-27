import { Avatar, Badge } from '@q-labs/cobalt';
import { fmtMoneyExact, fmtMoneyIn, fmtRate, fromMinor } from '../../lib/currency';
import { splitTravelers, type LedgerRow } from '../../lib/ledger';
import { travelerName } from '../../lib/travelers';
import type { Expense, Traveler } from '../../lib/types';
import { fmtDate } from '../../lib/utils';

const SPLIT_WORDS = { equal: 'equally', shares: 'by share', exact: 'by amount' } as const;

/** Who paid and how it was split, in words: "Quincy paid · split 3 ways by share". */
function paidAndSplit(expense: Expense & { payer_id: string }, travelers: readonly Traveler[]): string {
  const among = splitTravelers(expense);
  const split = among.length === 1
    ? `for ${travelerName(travelers, among[0])} only`
    : `split ${among.length} ways ${SPLIT_WORDS[expense.split!.type]}`; // a payer always comes with a split (expenseSchema)
  return `${travelerName(travelers, expense.payer_id)} paid · ${split}`;
}

/** The line about conversion under an expense in another currency: what it came to and at which rate, or that it has none. Null in the trip's own currency. */
function conversion({ expense, home }: LedgerRow, currency: string): string | null {
  if (expense.currency === currency) return null;
  if (home === null) return 'Not in totals or balances yet';
  // A home amount is only ever recorded with its rate and date (expenseSchema).
  const rate = fmtRate(expense.rate!, currency);
  return `${fmtMoneyExact(fromMinor(home, currency), currency)} · ${fmtMoneyIn(1, expense.currency)} = ${rate} on ${fmtDate(expense.rate_date)}`;
}

/**
 * One expense in the list: what it was for and what was paid, in the currency it
 * was paid in; who paid and how it was split; and for another currency what it
 * came to, with the rate and the day that rate is from. The whole row is one
 * button that opens the expense.
 */
export function ExpenseRow({ row, currency, travelers, onOpen }: {
  row: LedgerRow;
  currency: string;
  travelers: readonly Traveler[];
  onOpen: () => void;
}) {
  const { expense } = row;
  const { payer_id } = expense;
  const converted = conversion(row, currency);
  return (
    <button type="button" className="expense-row" onClick={onOpen}>
      {payer_id === null
        ? <span className="expense-no-payer" aria-hidden="true">–</span>
        : <Avatar name={travelerName(travelers, payer_id)} size="sm" aria-hidden="true" />}
      <span className="expense-title">{expense.description}</span>
      <span className="expense-amount">{fmtMoneyExact(expense.amount, expense.currency)}</span>
      <span className="expense-meta">
        <span>{payer_id === null ? 'No payer on file' : paidAndSplit({ ...expense, payer_id }, travelers)}</span>
        {expense.from_booking && <Badge>From booking</Badge>}
        {expense.kind === 'opening' && <Badge>Carried over</Badge>}
        {row.home === null && <Badge variant="warning">Rate unavailable</Badge>}
      </span>
      {converted && <span className="expense-converted">{converted}</span>}
      {payer_id === null && <span className="expense-converted">Counts toward spent. Not in balances.</span>}
    </button>
  );
}
