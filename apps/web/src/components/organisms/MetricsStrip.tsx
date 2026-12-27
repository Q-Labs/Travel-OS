import { HOME_CURRENCY, fmtMoneyIn, sumInCurrency } from '../../lib/currency';
import { useApp } from '../../app/AppContext';
import { daysBetween, fmtDate } from '../../lib/utils';
import type { Trip } from '../../lib/types';
import { MetricCard } from '@q-labs/cobalt';

/**
 * The row of summary cards above the pipeline: the next trip and how far away
 * it is, active plans, this year's spend and trips in motion. Spend counts only
 * trips budgeted in the home currency, since mixed currencies cannot be added.
 * It comes from the trips' expenses and is a dash when those did not load.
 * It is shown alone: there is no annual target until the user can set one (#142).
 */
export function MetricsStrip({ trips }: { trips: Trip[] }) {
  const { today, ledgerError, spentOn } = useApp();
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
  const ytd = sumInCurrency(ytdTrips, HOME_CURRENCY, (t) => spentOn(t.id) ?? 0, (t) => t.budget_currency);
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
        label={`${year} spend`}
        value={ledgerError ? '—' : fmtMoneyIn(ytd.total, HOME_CURRENCY)}
        delta={`${ytdTrips.length} ${ytdTrips.length === 1 ? 'trip' : 'trips'} this year`}
      />
      <MetricCard label="Trips in motion" value={String(totalTrips)} delta={`${dreaming} dreaming · ${archived} archived`} />
    </div>
  );
}
