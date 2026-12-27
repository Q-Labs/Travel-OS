import { useState } from 'react';
import { Banner, Button, SegmentedControl, Skeleton } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { useRecordPayments } from '../../app/useRecordPayments';
import { useRateRetry } from '../../app/useRateRetry';
import { fmtMoneyExact } from '../../lib/currency';
import type { Ledger } from '../../lib/ledger';
import type { Booking, BudgetLine, Expense, Traveler, Trip } from '../../lib/types';
import { ErrorState } from '../molecules/ErrorState';
import { BalancesPanel } from './BalancesPanel';
import { BookingPickerSheet } from './BookingPickerSheet';
import { BudgetPanel } from './BudgetPanel';
import { ExpenseEditor } from './ExpenseEditor';
import { ExpensesPanel } from './ExpensesPanel';

type LedgerView = 'budget' | 'expenses' | 'balances';

/** The sheet that is open: the form, on nothing, an expense or a booking, or the list of bookings to start from. */
type OpenSheet = { form: { expense?: Expense; booking?: Booking } } | 'bookings' | null;

const VIEWS: { value: LedgerView; label: string }[] = [
  { value: 'budget', label: 'Budget' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'balances', label: 'Balances' },
];

/**
 * The Budget tab of a trip: the plan, the expenses, and who owes whom, with a
 * switch between them. It holds what the views share: the loading and error
 * states, the warnings that a figure is incomplete, and the sheets.
 */
export function LedgerPanel({ trip, lines, bookings, ledger, travelers }: {
  trip: Trip;
  lines: readonly BudgetLine[];
  bookings: readonly Booking[];
  /** The trip's ledger, or null when its expenses did not load. */
  ledger: Ledger | null;
  travelers: readonly Traveler[];
}) {
  const { settlements, ledgerLoading, reloadLedger, unreadableLedger } = useApp();
  const [view, setView] = useState<LedgerView>('budget');
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const close = () => setSheet(null);
  const paidFor = bookings.filter((b) => b.cost > 0);
  const retry = useRateRetry(ledger?.unconverted ?? [], trip.budget_currency);

  const recording = useRecordPayments(trip);

  const body = () => {
    if (view === 'budget') return <BudgetPanel trip={trip} lines={lines} ledger={ledger} />;
    if (ledgerLoading) return <LedgerSkeleton />;
    if (!ledger) {
      return (
        <div className="trip-card">
          <ErrorState title="Expenses didn’t load" body="Nothing was changed. Try again." action={{ label: 'Try again', onClick: reloadLedger }} />
        </div>
      );
    }
    const add = () => setSheet({ form: {} });
    const balances = {
      ledger, travelers, payments: settlements.filter((p) => p.trip_id === trip.id),
      busy: recording.busy, onPaid: recording.markPaid, onUndo: recording.undo, onAdd: add,
    };
    const [first] = ledger.unconverted;
    const missing = ledger.unconverted.length;
    return (
      <>
        {unreadableLedger > 0 && (
          <Banner
            tone="warning"
            title={`${unreadableLedger} ${unreadableLedger === 1 ? 'expense or payment' : 'expenses or payments'} could not be read, so these figures may be too low.`}
          />
        )}
        {first && (
          <Banner
            tone="warning"
            title={missing === 1 ? 'One exchange rate is unavailable.' : `${missing} exchange rates are unavailable.`}
            action={(
              <>
                <Button variant="ghost" size="sm" onClick={retry.run}>{retry.pending ? 'Looking…' : 'Try again'}</Button>
                <Button variant="ghost" size="sm" onClick={() => setSheet({ form: { expense: first } })}>Enter a rate</Button>
              </>
            )}
          >
            {first.description} ({fmtMoneyExact(first.amount, first.currency)}){missing > 1 && ` and ${missing - 1} more`}
            {missing === 1 ? ' is' : ' are'} left out of totals and balances until a rate is set.
          </Banner>
        )}
        <p className="ledger-note" role="status" aria-label="Exchange rate">{retry.outcome}</p>
        {recording.failed && (
          <Banner
            tone="danger"
            title={recording.failed.message}
            action={<Button variant="ghost" size="sm" onClick={recording.failed.again}>Try again</Button>}
          />
        )}
        {view === 'balances' ? <BalancesPanel {...balances} /> : (
          <div className={ledger.rows.length > 0 ? 'expenses-grid' : undefined}>
            <ExpensesPanel
              ledger={ledger}
              tripTravelers={trip.travelers}
              travelers={travelers}
              onAdd={add}
              onFromBooking={paidFor.length > 0 ? () => setSheet('bookings') : undefined}
              onOpen={(expense) => setSheet({ form: { expense } })}
            />
            {ledger.rows.length > 0 && (
              <aside className="expenses-aside" aria-label="Balances"><BalancesPanel {...balances} compact /></aside>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <div className="ledger-stack">
      <SegmentedControl
        aria-label="Budget view" className="segments" options={VIEWS} value={view}
        onChange={(next) => setView(next as LedgerView)} // only ever one of VIEWS
      />
      {body()}
      {sheet === 'bookings' && ledger && (
        <BookingPickerSheet
          bookings={paidFor}
          expenses={ledger.rows.map((r) => r.expense)}
          currency={trip.budget_currency}
          onPick={(booking) => setSheet({ form: { booking } })}
          onClose={close}
        />
      )}
      {sheet !== null && sheet !== 'bookings' && (
        <ExpenseEditor trip={trip} categories={lines.map((l) => l.category)} travelers={travelers} {...sheet.form} onClose={close} />
      )}
    </div>
  );
}

/** Stands in for the list while the expenses are read. Only its first line is read out. */
function LedgerSkeleton() {
  return (
    <div className="ledger-stack">
      <p className="ledger-note" role="status">Loading expenses</p>
      <div className="ledger-card" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <Skeleton key={n} variant="block" className="ledger-loading" />)}
      </div>
    </div>
  );
}
