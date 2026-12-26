import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp, type InitialAppData } from '../../app/AppContext';
import { fmtMoneyIn } from '../../lib/currency';
import { fixtureTrip, makeExpense } from '../../storybook/fixtures';
import { MetricsStrip } from '../organisms/MetricsStrip';
import { TripCard } from '../organisms/TripCard';
import { ArchivePage } from './ArchivePage';
import { TripDetailPage } from './TripDetailPage';

vi.mock('../../lib/clients/wikipedia', () => ({ fetchDestinationSummary: vi.fn().mockResolvedValue(null) }));

/*
 * One "spent" figure (#98): the trip card, the trip page, the budget view, the
 * metrics and the archive all read the ledger. Two trips are used because one
 * trip cannot be both on the board and in the archive; each has the same expenses.
 */
const live = { ...fixtureTrip('tr-lisbon'), stage: 'booked' as const, budget_total: 2000 };
const past = { ...live, id: 'tr-past', stage: 'archived' as const, start_date: '2025-01-02', end_date: '2025-01-09' };
const expenses = [live, past].flatMap((t) => [
  makeExpense({ trip_id: t.id, amount: 300, category: 'Food' }),
  makeExpense({ trip_id: t.id, amount: 100, currency: 'EUR', home_amount: 110, rate: 1.1, rate_date: '2026-04-01', category: 'Taxis' }),
  makeExpense({ trip_id: t.id, amount: 5000, currency: 'EUR', home_amount: null }),
]);

function Everything() {
  const { trips, saveExpense } = useApp();
  const addOnBoth = async () => {
    await saveExpense(makeExpense({ trip_id: live.id, amount: 90 }));
    await saveExpense(makeExpense({ trip_id: past.id, amount: 90 }));
  };
  return (
    <>
      <button onClick={() => void addOnBoth()}>Add 90 to both</button>
      <div data-testid="card"><TripCard trip={live} /></div>
      <MetricsStrip trips={trips} />
      <div data-testid="archive"><ArchivePage /></div>
      <div data-testid="trip"><Routes><Route path="/app/trip/:tripId" element={<TripDetailPage />} /></Routes></div>
    </>
  );
}
function show(initial: InitialAppData = {}) {
  render(
    <MemoryRouter initialEntries={['/app/trip/tr-lisbon']}>
      <AppProvider initial={{ trips: [live, past], expenses, settlements: [], ...initial }}><Everything /></AppProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('tab', { name: /Budget/ }));
}
/** The figure on the metric card with this label. */
const metric = (label: string) => screen.getByText(label).parentElement;
const cardTitle = () => screen.getByTestId('card').querySelector('.tcard-progress')?.getAttribute('title') ?? null;

/** Checks that every place shows this much spent. */
function expectSpent(amount: number) {
  const money = fmtMoneyIn(amount, 'USD');
  expect(cardTitle()).toBe(`${money} of $2,000`);
  expect(metric('2026 spend')).toHaveTextContent(money);
  expect(metric('Lifetime spend')).toHaveTextContent(money);
  expect(screen.getByTestId('trip')).toHaveTextContent(`${money} / $2,000`);
  expect(document.querySelector('.budget-summary')).toHaveTextContent(`${money}of $2,000`);
}

beforeEach(() => window.localStorage.clear());

describe('spent', () => {
  it('is the ledger total everywhere, leaving out what has no rate and saying so', () => {
    show();
    expectSpent(410);
    expect(document.querySelector('.budget-summary-card')).toHaveTextContent('1 not converted');
  });

  it('changes everywhere when an expense is added, without a reload', async () => {
    show();
    await act(async () => { fireEvent.click(screen.getByText('Add 90 to both')); });
    expectSpent(500);
  });

  it('by category comes from the expenses, beside the planned amounts, with a line for one nobody planned', () => {
    show();
    const lines = [...document.querySelectorAll('.budget-line-head')].map((l) => l.textContent);
    expect(lines).toContain('Food$300 / $1,200');
    expect(lines).toContain('Lodging$0 / $2,800');
    expect(lines).toContain('Taxis$110 / not planned');
  });

  it('is shown as unknown, not as nothing, when the expenses did not load', () => {
    show({ ledgerError: { code: 'read_failed', message: 'down' }, expenses: [] });
    expect(cardTitle()).toBeNull();
    expect(metric('2026 spend')).toHaveTextContent('—');
    expect(metric('Lifetime spend')).toHaveTextContent('—');
    expect(screen.getByTestId('archive')).toHaveTextContent('1 trip');
    expect(screen.getByTestId('archive')).not.toHaveTextContent('$0');
    expect(screen.getByTestId('trip')).toHaveTextContent('— / $2,000');
    expect(document.querySelector('.budget-summary')).toHaveTextContent('—of $2,000');
  });
});
