import { ProgressMini } from '@q-labs/cobalt';
import { fmtMoneyIn, fromMinor } from '../../lib/currency';
import type { Ledger } from '../../lib/ledger';
import type { BudgetLine, Trip } from '../../lib/types';
import { BudgetConversion } from '../molecules/BudgetConversion';

/** How far along `spent` is towards `planned`, as a whole percentage no higher than 100. Nothing planned reads as 0. */
function percent(spent: number, planned: number): number {
  return planned ? Math.min(100, Math.round((spent / planned) * 100)) : 0;
}

/**
 * The budget against what was spent: the whole trip as a ring, then each
 * category. The planned amounts are typed; what was spent comes from the
 * expenses, so it always matches the ledger (#98). A category with expenses and
 * no plan gets its own line, because leaving it out would make the lines add up
 * to less than the total. With no ledger (the expenses did not load) every spent
 * figure is a dash, not a zero.
 */
export function BudgetPanel({ trip, lines, ledger }: { trip: Trip; lines: readonly BudgetLine[]; ledger: Ledger | null }) {
  const currency = trip.budget_currency;
  const money = (amount: number) => fmtMoneyIn(amount, currency);
  const total = ledger ? fromMinor(ledger.total, currency) : 0;
  const byCategory = ledger?.byCategory ?? {};
  const spentOn = (category: string) => fromMinor(byCategory[category] ?? 0, currency);
  const unplanned = Object.keys(byCategory).filter((category) => !lines.some((l) => l.category === category));
  const rows: { category: string; planned: number | null }[] = [
    ...lines.map((l) => ({ category: l.category, planned: l.total })),
    ...unplanned.map((category) => ({ category, planned: null })),
  ];
  const pct = percent(total, trip.budget_total);
  const unconverted = ledger?.unconverted.length ?? 0;

  return (
    <section className="trip-budget-grid">
      <div className="trip-card budget-summary-card">
        <div className="section-heading">
          <h3>Budget</h3>
          <p>Total spend versus planned budget.</p>
        </div>
        <div className="budget-ring" style={{ ['--budget-pct' as string]: `${pct}%` }}>
          <div>
            <strong>{ledger ? `${pct}%` : '—'}</strong>
            <span>spent</span>
          </div>
        </div>
        <div className="budget-summary">
          <strong>{ledger ? money(total) : '—'}</strong>
          <span>of {money(trip.budget_total)}</span>
        </div>
        {unconverted > 0 && <p className="budget-note">{unconverted} not converted</p>}
        <BudgetConversion trip={trip} />
      </div>
      <div className="trip-card">
        <div className="section-heading">
          <h3>By category</h3>
          <p>How spend is distributed.</p>
        </div>
        <div className="budget-lines">
          {rows.map(({ category, planned }) => (
            <div key={category} className="budget-line">
              <div className="budget-line-head">
                <span>{category}</span>
                <strong>{ledger ? money(spentOn(category)) : '—'} / {planned === null ? 'not planned' : money(planned)}</strong>
              </div>
              <ProgressMini value={percent(spentOn(category), planned ?? 0)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
