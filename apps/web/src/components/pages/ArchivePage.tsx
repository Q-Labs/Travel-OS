import { useNavigate } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { daysBetween } from '../../lib/utils';
import { HOME_CURRENCY, fmtMoneyIn, sumInCurrency } from '../../lib/currency';
import { MetricCard } from '@q-labs/cobalt';
import { EmptyState } from '../molecules/EmptyState';
import { TripCard } from '../organisms/TripCard';

/**
 * The Archive page: lifetime figures (trips, countries, days traveled and spend
 * in the home currency) and the archived trips grouped by year, newest first.
 */
export function ArchivePage() {
  const { trips, ledgerError, spentOn } = useApp();
  const navigate = useNavigate();
  const onOpen = (id: string) => navigate(`/app/trip/${id}`);

  const archived = trips
    .filter((t) => t.stage === 'archived')
    .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''));

  const byYear: Record<number, typeof archived> = {};
  archived.forEach((t) => {
    const y = new Date(t.start_date! + 'T00:00:00').getFullYear();
    (byYear[y] = byYear[y] ?? []).push(t);
  });

  const allCountries = new Set(archived.map((t) => t.country));
  const allDays = archived.reduce(
    (s, t) => s + (t.nights || (t.start_date && t.end_date ? daysBetween(t.start_date, t.end_date) : 0)),
    0,
  );
  // Same reasoning as the pipeline metrics: only home-currency trips are
  // summed, and anything left out is disclosed rather than silently folded in.
  const spendOf = (some: typeof archived) => sumInCurrency(some, HOME_CURRENCY, (t) => spentOn(t.id) ?? 0, (t) => t.budget_currency);
  /** A spend figure, or a dash when the expenses did not load: not knowing is not zero. */
  const money = (amount: number) => (ledgerError ? '—' : fmtMoneyIn(amount, HOME_CURRENCY));
  const lifetime = spendOf(archived);
  const totalSpend = lifetime.total;
  const avgSpend = lifetime.counted > 0 ? totalSpend / lifetime.counted : 0;

  const countryList = [...allCountries].slice(0, 3).join(', ') + (allCountries.size > 3 ? '…' : '');

  return (
    <div className="archive">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginTop: 16, marginBottom: 20 }}>
        <MetricCard label="Lifetime trips" value={String(archived.length)} delta="completed and logged" />
        <MetricCard label="Countries" value={String(allCountries.size)} delta={countryList} />
        <MetricCard label="Days traveled" value={String(allDays)} delta="across all archived trips" />
        <MetricCard
          label="Lifetime spend"
          value={money(totalSpend)}
          delta={`avg ${money(avgSpend)}/trip${
            lifetime.excluded > 0 ? ` · ${lifetime.excluded} in other currencies not counted` : ''
          }`}
        />
      </div>

      {Object.keys(byYear)
        .map(Number)
        .sort((a, b) => b - a)
        .map((y) => {
          const yearTrips = byYear[y];
          const ySpend = spendOf(yearTrips).total;
          const yDays = yearTrips.reduce((s, t) => s + (t.nights || 0), 0);
          return (
            <div key={y} className="archive-year">
              <div>
                <h2>{y}</h2>
                <div className="archive-year-stats">
                  {yearTrips.length} {yearTrips.length === 1 ? 'trip' : 'trips'}<br />
                  {yDays} days<br />
                  {money(ySpend)}
                </div>
              </div>
              <div className="archive-trips">
                {yearTrips.map((t) => (
                  <TripCard key={t.id} trip={t} onClick={() => onOpen(t.id)} />
                ))}
              </div>
            </div>
          );
        })}

      {archived.length === 0 && (
        <EmptyState title="Nothing archived yet." body="Completed trips will appear here." />
      )}
    </div>
  );
}
