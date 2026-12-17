import { HOME_CURRENCY, fmtMoneyIn, sumInCurrency } from '../../lib/currency';
import { useApp } from '../../app/AppContext';
import { daysBetween, fmtDate } from '../../lib/utils';
import type { Trip } from '../../lib/types';
import { MetricCard } from '@q-labs/cobalt';

/**
 * The row of summary cards above the pipeline: the next trip and how far away
 * it is, active plans, this year's spend and trips in motion. Spend counts only
 * trips budgeted in the home currency, since mixed currencies cannot be added,
 * and is shown against an annual target that is hard-coded for now (#137
 * removes it).
 */
export function MetricsStrip({ trips }: { trips: Trip[] }) {
  const { today } = useApp();
  const upcoming = trips
    .filter((t) => t.start_date && daysBetween(today, t.start_date) >= 0)
    .sort((a, b) => a.start_date!.localeCompare(b.start_date!));
  const next = upcoming[0];
  const nextDays = next ? daysBetween(today, next.start_date!) : null;

  const active = trips.filter((t) => ['planning', 'booked', 'upcoming'].includes(t.stage)).length;

  const year = today.getFullYear();
  const ytdTrips = trips.filter((t) => {
    if (!t.start_date) return false;
    return new Date(t.start_date + 'T00:00:00').getFullYear() === year;
  });
  // Only home-currency trips are summed; mixing ¥ and $ into one figure would
  // be nonsense and there are no live rates here to convert with.
  const ytd = sumInCurrency(ytdTrips, HOME_CURRENCY, (t) => t.budget_spent, (t) => t.budget_currency);
  const ytdSpend = ytd.total;
  const annualBudget = 30000;
  const ytdPct = Math.min(100, (ytdSpend / annualBudget) * 100);
  const totalTrips = trips.filter((t) => t.stage !== 'archived').length;

  const dreaming = trips.filter((t) => t.stage === 'dreaming').length;
  const archived = trips.filter((t) => t.stage === 'archived').length;

  return (
    <div className="metrics">
      <MetricCard
        label="Next trip"
        value={next ? `${nextDays} ${nextDays === 1 ? 'day' : 'days'}` : '—'}
        delta={next ? `${next.destination} · ${fmtDate(next.start_date)}` : 'nothing booked'}
      />
      <MetricCard label="Active plans" value={String(active)} delta="across Planning, Booked, Upcoming" />
      <MetricCard
        label={`${year} spend of ${fmtMoneyIn(annualBudget, HOME_CURRENCY)}`}
        value={fmtMoneyIn(ytdSpend, HOME_CURRENCY)}
        delta={`${ytdPct.toFixed(0)}% of annual`}
      />
      <MetricCard label="Trips in motion" value={String(totalTrips)} delta={`${dreaming} dreaming · ${archived} archived`} />
    </div>
  );
}
