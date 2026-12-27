import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InitialAppData } from '../../app/AppContext';
import type * as AppContextModule from '../../app/AppContext';
import { fetchRateOn } from '../../lib/clients/frankfurter';
import { fail } from '../../lib/result';
import type { Expense } from '../../lib/types';
import { makeExpense } from '../../storybook/fixtures';
import { press, pressIn, row, showLedger } from '../../storybook/ledgerHarness';

vi.mock('../../lib/clients/wikipedia', () => ({ fetchDestinationSummary: vi.fn().mockResolvedValue(null) }));
vi.mock('../../lib/clients/frankfurter', () => ({ fetchRates: vi.fn().mockResolvedValue(null), fetchRateOn: vi.fn() }));

/** Actions a test replaces, so it can make one fail or look at what was sent. The rest of the app is real. */
let actions: Partial<ReturnType<typeof AppContextModule.useApp>> = {};
vi.mock('../../app/AppContext', async (original) => {
  const real = await original<typeof AppContextModule>();
  return { ...real, useApp: () => ({ ...real.useApp(), ...actions }) };
});

const expenses: Expense[] = [
  makeExpense({ description: 'Van to dinner', amount: 68, currency: 'EUR', home_amount: 73.78, rate: 1.085, rate_date: '2026-04-10', spent_on: '2026-04-11', category: 'Transport', split: { type: 'shares', parts: { t1: 3, t2: 1, t5: 1 } } }),
  makeExpense({ description: 'Groceries', amount: 40, spent_on: '2026-04-11', category: 'Food', payer_id: 't2' }),
  makeExpense({ description: 'Surf lesson', amount: 90, spent_on: '2026-04-12', category: 'Activities', payer_id: 't5', split: { type: 'exact', parts: { t1: 45, t5: 45 } } }),
  makeExpense({ description: 'Museum', amount: 12, spent_on: '2026-04-09', category: 'Activities', split: { type: 'equal', among: ['t1'] } }),
  makeExpense({ description: 'BA 501', amount: 200, spent_on: '2026-04-01', category: 'Flights', from_booking: true }),
  makeExpense({ description: 'Spent before expenses were tracked', kind: 'opening', amount: 500, spent_on: '2026-03-01', category: 'Other', payer_id: null, split: null }),
];
const fado = makeExpense({ description: 'Fado night', amount: 95, currency: 'EUR', home_amount: null, spent_on: '2026-04-12', category: 'Activities' });

const show = (initial: InitialAppData = {}, view = 'Expenses') => showLedger({ expenses, ...initial }, view);
const list = () => screen.getByRole('region', { name: 'Expenses by day' });
/** The descriptions in the list, top to bottom. */
const listed = () => [...list().querySelectorAll('.expense-title')].map((e) => e.textContent);

beforeEach(() => {
  window.localStorage.clear();
  actions = {};
  vi.mocked(fetchRateOn).mockReset().mockResolvedValue(null);
});

describe('the Budget tab’s three views (#95)', () => {
  it('starts on the budget and switches, marking the one that is on', () => {
    show({}, 'Budget');
    const view = screen.getByRole('group', { name: 'Budget view' });
    expect(within(view).getByRole('button', { name: 'Budget' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'By category' })).toBeInTheDocument();
    press('Expenses');
    expect(within(view).getByRole('button', { name: 'Expenses' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(view).getByRole('button', { name: 'Budget' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('heading', { name: 'By category' })).not.toBeInTheDocument();
  });
});

describe('the expenses list (#95)', () => {
  it('shows the total to the cent and how many expenses are in it', () => {
    show();
    expect(screen.getByText('$915.78')).toBeInTheDocument();
    expect(screen.getByText('6 expenses, in USD')).toBeInTheDocument();
  });

  it('groups expenses by day, newest first and the last one added on top, each day with its own total', () => {
    show();
    expect(listed()).toEqual(['Surf lesson', 'Groceries', 'Van to dinner', 'Museum', 'BA 501', 'Spent before expenses were tracked']);
    const days = [...list().querySelectorAll('.expense-day-head')].map((d) => d.textContent);
    expect(days.slice(0, 2)).toEqual(['Sun, Apr 12$90.00', 'Sat, Apr 11$113.78']);
  });

  it('says who paid, how it was split, what was paid, and what that came to at which rate and date', () => {
    show();
    expect(row(/Van to dinner/)).toHaveTextContent('Quincy paid · split 3 ways by share');
    expect(row(/Van to dinner/)).toHaveTextContent('€68.00');
    expect(row(/Van to dinner/)).toHaveTextContent('$73.78 · €1 = $1.0850 on Apr 10');
    expect(row(/Groceries/)).toHaveTextContent('Maren paid · split 2 ways equally');
    expect(row(/Surf lesson/)).toHaveTextContent('Dev paid · split 2 ways by amount');
    expect(row(/Museum/)).toHaveTextContent('Quincy paid · for Quincy only');
    expect(row(/BA 501/)).toHaveTextContent('From booking');
  });

  it('says that a total carried over has no payer and is not in balances', () => {
    show();
    const carried = row(/Spent before/);
    expect(carried).toHaveTextContent('No payer on file');
    expect(carried).toHaveTextContent('Carried over');
    expect(carried).toHaveTextContent('Counts toward spent. Not in balances.');
  });

  it('names someone who is no longer on the account without breaking', () => {
    show({ expenses: [makeExpense({ payer_id: 'gone' })] });
    expect(row(/Dinner/)).toHaveTextContent('Former traveler paid');
  });
});

describe('the filters (#95)', () => {
  it('shows only what a traveler paid or shares in, and Everyone clears it', () => {
    show();
    pressIn('Filter by traveler', 'Dev');
    expect(listed()).toEqual(['Surf lesson', 'Van to dinner']);
    pressIn('Filter by traveler', 'Everyone');
    expect(listed()).toHaveLength(6);
  });

  it('has a chip for each category with an expense and no other, with that category’s count and total', () => {
    show();
    const chips = within(screen.getByRole('group', { name: 'Filter by category' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['All categories', 'Activities', 'Flights', 'Food', 'Other', 'Transport']);
    pressIn('Filter by category', 'Activities');
    expect(listed()).toEqual(['Surf lesson', 'Museum']);
    expect(screen.getByText('2 expenses in Activities · $102.00')).toBeInTheDocument();
    pressIn('Filter by category', 'Food');
    expect(screen.getByText('1 expense in Food · $40.00')).toBeInTheDocument();
    pressIn('Filter by category', 'All categories');
    expect(listed()).toHaveLength(6);
  });

  it('applies both together, and names both when they have nothing in common', () => {
    show();
    pressIn('Filter by traveler', 'Dev');
    pressIn('Filter by category', 'Activities');
    expect(listed()).toEqual(['Surf lesson']);
    pressIn('Filter by traveler', 'Ezra');
    pressIn('Filter by category', 'Food');
    expect(screen.getByText('No Food expenses involve Ezra')).toBeInTheDocument();
    press('Show everyone');
    expect(listed()).toEqual(['Groceries']);
    pressIn('Filter by traveler', 'Ezra');
    press('Show all categories');
    expect(screen.getByText('No expenses involve Ezra')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all categories' })).not.toBeInTheDocument();
    press('Show everyone');
    expect(listed()).toHaveLength(6);
  });
});

describe('an expense with no exchange rate (#95)', () => {
  const pair = [...expenses, fado];

  it('is marked, left out of the total and counted in words', () => {
    show({ expenses: pair });
    expect(row(/Fado night/)).toHaveTextContent('Rate unavailable');
    expect(row(/Fado night/)).toHaveTextContent('Not in totals or balances yet');
    expect(screen.getByText('$915.78')).toBeInTheDocument();
    expect(screen.getByText('6 expenses, in USD · 1 not converted')).toBeInTheDocument();
    expect(screen.getByText(/One exchange rate is unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/^Fado night \(/)).toHaveTextContent('Fado night (€95.00) is left out of totals and balances until a rate is set.');
  });

  it('counts them when there are several', () => {
    show({ expenses: [fado, makeExpense({ currency: 'GBP', home_amount: null })] });
    expect(screen.getByText(/2 exchange rates are unavailable/)).toBeInTheDocument();
  });

  it('looks the rate up again for the day it was spent, and keeps it with the expense', async () => {
    vi.mocked(fetchRateOn).mockResolvedValue({ rate: 1.1, date: '2026-04-10' });
    show({ expenses: pair });
    await act(async () => press('Try again'));
    expect(vi.mocked(fetchRateOn).mock.calls[0]?.slice(0, 3)).toEqual(['EUR', 'USD', '2026-04-12']);
    expect(row(/Fado night/)).toHaveTextContent('$104.50 · €1 = $1.1000 on Apr 10');
    expect(screen.getByText('$1,020.28')).toBeInTheDocument();
    expect(screen.queryByText(/exchange rate is unavailable/)).not.toBeInTheDocument();
  });

  it('says it is looking, and a second press while it is does nothing', async () => {
    let answer: (q: null) => void = () => {};
    vi.mocked(fetchRateOn).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    show({ expenses: pair });
    press('Try again');
    press('Looking…');
    await act(async () => answer(null));
    expect(fetchRateOn).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  /** Presses Try again, changes something while the rate is on its way, then lets it arrive. */
  async function whileLooking(change: () => Promise<void>) {
    let answer: (q: { rate: number; date: string }) => void = () => {};
    vi.mocked(fetchRateOn).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    show({ expenses: pair });
    press('Try again');
    await change();
    await act(async () => answer({ rate: 1.1, date: '2026-04-10' }));
  }
  const edit = async (label: string, value: string) => {
    fireEvent.click(row(/Fado night/));
    fireEvent.change(await screen.findByLabelText(label), { target: { value } });
    await act(async () => press('Save expense'));
  };

  it('keeps an edit made while the rate was on its way, and prices the expense as it is now', async () => {
    await whileLooking(() => edit('Amount', '100'));
    expect(row(/Fado night/)).toHaveTextContent('€100.00');
    expect(row(/Fado night/)).toHaveTextContent('$110.00 · €1 = $1.1000 on Apr 10');
  });

  it('does not bring back an expense deleted while the rate was on its way', async () => {
    await whileLooking(async () => {
      fireEvent.click(row(/Fado night/));
      press('Delete expense');
      await act(async () => press('Delete'));
    });
    expect(screen.queryByText('Fado night')).not.toBeInTheDocument();
  });

  it.each([['Currency', 'GBP', /£95.00/], ['Date', '2026-04-13', /Mon, Apr 13/]])(
    'does not use the rate when the %s changed meanwhile, because it is for the old one', async (label, value, shown) => {
      await whileLooking(() => edit(label, value));
      expect(list()).toHaveTextContent(shown);
      expect(row(/Fado night/)).toHaveTextContent('Rate unavailable');
    },
  );

  it('does not replace a rate typed meanwhile', async () => {
    await whileLooking(() => edit('What €1 was worth in USD', '1.5'));
    expect(row(/Fado night/)).toHaveTextContent('€1 = $1.5000');
  });

  it('asks the real service through the browser', async () => {
    const real = await vi.importActual<typeof import('../../lib/clients/frankfurter')>('../../lib/clients/frankfurter');
    vi.mocked(fetchRateOn).mockImplementation(real.fetchRateOn);
    const fetched = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ date: '2026-04-10', rates: { USD: 1.1 } }) });
    vi.stubGlobal('fetch', fetched);
    show({ expenses: pair });
    await act(async () => press('Try again'));
    expect(row(/Fado night/)).toHaveTextContent('$104.50');
    expect(fetched.mock.calls[0][0]).toBe('https://api.frankfurter.dev/v1/2026-04-12?base=EUR&symbols=USD');
  });

  it('says so when there is still no rate', async () => {
    show({ expenses: pair });
    await act(async () => press('Try again'));
    expect(screen.getByRole('status', { name: 'Exchange rate' })).toHaveTextContent('Still no rate. Try again later, or enter one.');
  });

  it('says so when the rate came but was not saved', async () => {
    vi.mocked(fetchRateOn).mockResolvedValue({ rate: 1.1, date: '2026-04-10' });
    actions = { priceExpense: vi.fn().mockResolvedValue(fail('offline', "There's no connection.")) };
    show({ expenses: pair });
    await act(async () => press('Try again'));
    expect(screen.getByRole('status', { name: 'Exchange rate' })).toHaveTextContent("Not saved. There's no connection.");
  });

  it('asks for today’s rate when the expense is dated ahead, because tomorrow’s does not exist', async () => {
    show({ expenses: [{ ...fado, spent_on: '2026-09-01' }] });
    await act(async () => press('Try again'));
    expect(vi.mocked(fetchRateOn).mock.calls[0]?.[2]).toBe('2026-04-20');
  });
});

describe('the other states of the list (#95)', () => {
  it('says there are no expenses and offers a first step', () => {
    show({ expenses: [] });
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start from a booking' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Filter by traveler' })).not.toBeInTheDocument();
  });

  it('says it is loading', () => {
    show({ ledgerLoading: true });
    expect(screen.getByText('Loading expenses')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('No expenses yet')).not.toBeInTheDocument();
  });

  it('says the expenses did not load and reads them again', () => {
    const reloadLedger = vi.fn();
    actions = { reloadLedger };
    show({ expenses: [], ledgerError: { code: 'read_failed', message: 'down' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Expenses didn’t load');
    expect(screen.queryByText('No expenses yet')).not.toBeInTheDocument();
    press('Try again');
    expect(reloadLedger).toHaveBeenCalledTimes(1);
  });

  it('says when some records could not be read, because the figures are then too low', () => {
    show({ unreadableLedger: 2 });
    expect(screen.getByText(/2 expenses or payments could not be read/)).toBeInTheDocument();
  });

  it('says it for one record too', () => {
    show({ unreadableLedger: 1 });
    expect(screen.getByText(/1 expense or payment could not be read/)).toBeInTheDocument();
  });
});
