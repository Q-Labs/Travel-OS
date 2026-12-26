import { useState } from 'react';
import { useApp } from '../../app/AppContext';
import { useRateRetry } from '../../app/useRateRetry';
import { fmtMoneyExact } from '../../lib/currency';
import type { Ledger } from '../../lib/ledger';
import type { Booking, BudgetLine, Traveler, Trip } from '../../lib/types';
import { Banner } from '../atoms/Banner';
import { ChoiceGroup } from '../molecules/ChoiceGroup';
import { ErrorState } from '../molecules/ErrorState';
import { BudgetPanel } from './BudgetPanel';
import { ExpensesPanel } from './ExpensesPanel';

type LedgerView = 'budget' | 'expenses' | 'balances';

const VIEWS: { value: LedgerView; label: string }[] = [
  { value: 'budget', label: 'Budget' },
  { value: 'expenses', label: 'Expenses' },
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
  const { ledgerLoading, reloadLedger, unreadableLedger } = useApp();
  const [view, setView] = useState<LedgerView>('budget');
  const retry = useRateRetry(ledger?.unconverted ?? [], trip.budget_currency);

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
    const [first] = ledger.unconverted;
    const missing = ledger.unconverted.length;
    return (
      <>
        {unreadableLedger > 0 && (
          <Banner tone="notice">
            {unreadableLedger} {unreadableLedger === 1 ? 'expense or payment' : 'expenses or payments'} could not be read, so these figures may be too low.
          </Banner>
        )}
        {first && (
          <Banner tone="notice" action={{ label: retry.pending ? 'Looking…' : 'Try again', onClick: retry.run }}>
            {missing === 1 ? 'One exchange rate is unavailable. ' : `${missing} exchange rates are unavailable. `}
            {first.description} ({fmtMoneyExact(first.amount, first.currency)}){missing > 1 && ` and ${missing - 1} more`}
            {missing === 1 ? ' is' : ' are'} left out of totals and balances until a rate is set.
          </Banner>
        )}
        <p className="ledger-note" role="status" aria-label="Exchange rate">{retry.outcome}</p>
        <ExpensesPanel
          ledger={ledger}
          tripTravelers={trip.travelers}
          travelers={travelers}
          onAdd={() => {}}
          onFromBooking={bookings.length > 0 ? () => {} : undefined}
          onOpen={() => {}}
        />
      </>
    );
  };

  return (
    <div className="ledger-stack">
      <ChoiceGroup label="Budget view" look="segments" choices={VIEWS} value={view} onChange={setView} />
      {body()}
    </div>
  );
}

/** Stands in for the list while the expenses are read. Only its first line is read out. */
function LedgerSkeleton() {
  return (
    <div className="ledger-stack">
      <p className="ledger-note" role="status">Loading expenses</p>
      <div className="ledger-card" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <div key={n} className="ledger-skeleton" />)}
      </div>
    </div>
  );
}
