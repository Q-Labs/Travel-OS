import { useState } from 'react';
import { Avatar, Button } from '@q-labs/cobalt';
import { fmtMoneyExact, fromMinor } from '../../lib/currency';
import { involves, splitTravelers, type Ledger, type LedgerRow } from '../../lib/ledger';
import { travelerName } from '../../lib/travelers';
import type { Expense, Traveler } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { ChoiceGroup } from '../molecules/ChoiceGroup';
import { EmptyState } from '../molecules/EmptyState';
import { ExpenseRow } from '../molecules/ExpenseRow';

/** The filter value that lets everything through. No traveler id or category is an empty string. */
const ALL = '';

/** "1 expense", "3 expenses". */
const counted = (n: number) => `${n} ${n === 1 ? 'expense' : 'expenses'}`;

/** What some rows come to together, in minor units. A row with no rate adds nothing. */
const sum = (rows: readonly LedgerRow[]) => rows.reduce((total, r) => total + (r.home ?? 0), 0);

/** The rows by day, newest day first. Within a day the one added last comes first. */
function byDay(rows: readonly LedgerRow[]): { day: string; rows: LedgerRow[] }[] {
  const days = new Map<string, LedgerRow[]>();
  for (const row of rows) days.set(row.expense.spent_on, [row, ...(days.get(row.expense.spent_on) ?? [])]);
  return [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, dayRows]) => ({ day, rows: dayRows }));
}

/**
 * A trip's expenses (#95): the total to the cent, a filter by traveler and one
 * by category that work together, and the expenses by day, newest first. What
 * has no exchange rate is counted in words and never added in. When the filters
 * leave nothing it says which ones, and offers to clear each.
 */
export function ExpensesPanel({ ledger, tripTravelers, travelers, onAdd, onFromBooking, onOpen }: {
  ledger: Ledger;
  tripTravelers: readonly string[];
  travelers: readonly Traveler[];
  onAdd: () => void;
  /** Left out when the trip has no booking to start from. */
  onFromBooking?: () => void;
  onOpen: (expense: Expense) => void;
}) {
  const [chosenTraveler, setTraveler] = useState(ALL);
  const [chosenCategory, setCategory] = useState(ALL);
  const { rows, currency } = ledger;
  const money = (units: number) => fmtMoneyExact(fromMinor(units, currency), currency);
  const add = (
    <>
      <Button onClick={onAdd}>Add expense</Button>
      {onFromBooking && <Button variant="ghost" onClick={onFromBooking}>Start from a booking</Button>}
    </>
  );

  if (rows.length === 0) {
    return (
      <div className="trip-card">
        <EmptyState title="No expenses yet" body="Add what each person pays as it happens. Balances are worked out from the list.">
          {add}
        </EmptyState>
      </div>
    );
  }

  // Someone taken off the trip keeps their chip while an expense still names them.
  const people = [...new Set([
    ...tripTravelers,
    ...rows.flatMap(({ expense }) => [...(expense.payer_id === null ? [] : [expense.payer_id]), ...splitTravelers(expense)]),
  ])];
  const categories = [...new Set(rows.map((r) => r.expense.category))].sort();
  // The last expense of a category can be removed while its chip is on.
  const category = categories.includes(chosenCategory) ? chosenCategory : ALL;
  const traveler = people.includes(chosenTraveler) ? chosenTraveler : ALL;
  const shown = rows.filter(({ expense }) =>
    (category === ALL || expense.category === category) && (traveler === ALL || involves(expense, traveler)));
  const name = travelerName(travelers, traveler);
  const which = category === ALL ? '' : `${category} `;
  const unconverted = ledger.unconverted.length;

  return (
    <div className="ledger-stack">
      <div className="ledger-top">
        <div className="ledger-total">
          <span className="field-label">Trip spend</span>
          <strong>{money(ledger.total)}</strong>
          <span>
            {counted(rows.length - unconverted)}, in {currency}
            {unconverted > 0 && ` · ${unconverted} not converted`}
          </span>
        </div>
        <div className="ledger-actions">{add}</div>
      </div>
      <ChoiceGroup
        label="Filter by traveler"
        look="chips"
        value={traveler}
        onChange={setTraveler}
        choices={[
          { value: ALL, label: 'Everyone' },
          ...people.map((id) => {
            const label = travelerName(travelers, id);
            return { value: id, label, mark: <Avatar name={label} size="sm" aria-hidden="true" /> };
          }),
        ]}
      />
      <ChoiceGroup
        label="Filter by category"
        look="chips"
        value={category}
        onChange={setCategory}
        choices={[{ value: ALL, label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c }))]}
      />
      {/* Always in the page, so that a screen reader reads out a new count. */}
      <p className="ledger-note" role="status" aria-label="Category total">
        {category !== ALL && shown.length > 0 && `${counted(shown.length)} in ${category} · ${money(sum(shown))}`}
      </p>
      {shown.length === 0 ? (
        <div className="trip-card">
          <EmptyState
            title={`No ${which}expenses involve ${name}`}
            body={`${name} isn’t the payer or part of the split on any ${which}expense.`}
          >
            {category !== ALL && <Button variant="ghost" onClick={() => setCategory(ALL)}>Show all categories</Button>}
            <Button variant="ghost" onClick={() => setTraveler(ALL)}>Show everyone</Button>
          </EmptyState>
        </div>
      ) : (
        <section className="ledger-card" aria-label="Expenses by day">
          {byDay(shown).map(({ day, rows: dayRows }) => (
            <div key={day}>
              <h4 className="expense-day-head">
                <span>{fmtDate(day, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                <span>{money(sum(dayRows))}</span>
              </h4>
              <ul className="ledger-list">
                {dayRows.map((row) => (
                  <li key={row.expense.id}>
                    <ExpenseRow row={row} currency={currency} travelers={travelers} onOpen={() => onOpen(row.expense)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
