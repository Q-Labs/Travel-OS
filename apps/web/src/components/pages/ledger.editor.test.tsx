import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AppContextModule from '../../app/AppContext';
import { fetchRateOn, type RateQuote } from '../../lib/clients/frankfurter';
import { fail, ok, type Result } from '../../lib/result';
import type { Booking, Expense } from '../../lib/types';
import { makeExpense } from '../../storybook/fixtures';
import { choose, press, row, showLedger, trip } from '../../storybook/ledgerHarness';

vi.mock('../../lib/clients/wikipedia', () => ({ fetchDestinationSummary: vi.fn().mockResolvedValue(null) }));
vi.mock('../../lib/clients/frankfurter', () => ({ fetchRates: vi.fn().mockResolvedValue(null), fetchRateOn: vi.fn() }));

/** Actions a test replaces, so it can make one fail or look at what was sent. The rest of the app is real. */
let actions: Partial<ReturnType<typeof AppContextModule.useApp>> = {};
vi.mock('../../app/AppContext', async (original) => {
  const real = await original<typeof AppContextModule>();
  return { ...real, useApp: () => ({ ...real.useApp(), ...actions }) };
});

const saveExpense = vi.fn<(e: Expense) => Promise<Result<void>>>();
/** Collects what is sent and lets it save. */
const watchSaves = () => { actions = { saveExpense }; };
const sent = () => saveExpense.mock.lastCall![0];

const sheet = () => screen.getByRole('dialog', { name: /expense/i });
const type = (label: string | RegExp, value: string) => fireEvent.change(within(sheet()).getByLabelText(label), { target: { value } });
const save = () => act(async () => { fireEvent.click(within(sheet()).getByRole('button', { name: 'Save expense' })); });
const tick = (name: string) => fireEvent.click(within(sheet()).getByRole('checkbox', { name }));

function openNew(over: Parameters<typeof showLedger>[0] = {}) {
  showLedger({ expenses: [], ...over });
  press('Add expense');
}
function fill(amount = '68') {
  type('What was it for?', 'Van to dinner');
  type('Amount', amount);
}

beforeEach(() => {
  window.localStorage.clear();
  actions = {};
  saveExpense.mockReset().mockResolvedValue(ok(undefined));
  vi.mocked(fetchRateOn).mockReset().mockResolvedValue(null);
});

describe('adding an expense (#96)', () => {
  it('starts on today, the trip’s currency, the account holder as payer and everyone in the split', async () => {
    watchSaves();
    openNew();
    expect(within(sheet()).getByLabelText('What was it for?')).toHaveFocus();
    fill();
    await save();
    expect(sent()).toMatchObject({
      trip_id: trip.id, kind: 'expense', description: 'Van to dinner', amount: 68, currency: 'USD', spent_on: '2026-04-20',
      payer_id: 't1', split: { type: 'equal', among: ['t1', 't2', 't3', 't5'] }, home_amount: 68, home_currency: 'USD',
      rate: null, rate_date: null, from_booking: false,
    });
    expect(sent().id).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/);
  });

  it('shows in the list once saved, with the sheet closed and “Saved.”', async () => {
    openNew();
    fill();
    type('Category', 'Transport');
    type('Paid by', 't2');
    type('Date', '2026-04-11');
    await save();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row(/Van to dinner/)).toHaveTextContent('Maren paid · split 4 ways equally');
    expect(screen.getByText('Sat, Apr 11')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transport' })).toBeInTheDocument();
  });

  it('splits among only some travelers', async () => {
    watchSaves();
    openNew();
    fill('30');
    tick('Ezra');
    tick('Dev');
    expect(within(sheet()).getByRole('checkbox', { name: 'Ezra' })).not.toBeChecked();
    expect(within(sheet()).getByText('Split equally between 2')).toBeInTheDocument();
    tick('Dev');
    await save();
    expect(sent().split).toEqual({ type: 'equal', among: ['t1', 't2', 't5'] });
  });

  it('splits by share, showing what each comes to as the shares change', async () => {
    watchSaves();
    openNew();
    fill('68');
    tick('Ezra');
    choose('By share');
    const more = within(sheet()).getByRole('button', { name: 'More shares for Quincy' });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(within(sheet()).getByRole('group', { name: 'Shares for Quincy' })).toHaveTextContent('3');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Fewer shares for Quincy' }));
    fireEvent.click(more);
    expect(within(sheet()).getByText('5 shares in total')).toBeInTheDocument();
    expect(within(sheet()).getByText('$40.80')).toBeInTheDocument();
    // Nobody in the split can have less than one share: untick them instead.
    expect(within(sheet()).getByRole('button', { name: 'Fewer shares for Maren' })).toBeDisabled();
    await save();
    expect(sent().split).toEqual({ type: 'shares', parts: { t1: 3, t2: 1, t5: 1 } });
  });

  it('splits by exact amount, and blocks a save that does not add up, saying how much is left', async () => {
    watchSaves();
    openNew();
    fill('68');
    tick('Ezra');
    choose('By amount');
    type('Amount', '');
    type('Amount for Quincy', '30');
    expect(within(sheet()).getByText('$30.00 too much')).toBeInTheDocument();
    type('Amount', '68');
    type('Amount for Maren', '15');
    type('Amount for Dev', '15');
    expect(within(sheet()).queryByRole('alert')).not.toBeInTheDocument();
    await save();
    expect(saveExpense).not.toHaveBeenCalled();
    expect(within(sheet()).getByRole('alert')).toHaveTextContent('$8.00 still to assign');
    expect(within(sheet()).getByRole('alert')).toHaveFocus();
    type('Amount for Dev', '25');
    expect(within(sheet()).getByRole('alert')).toHaveTextContent('$2.00 too much');
    type('Amount for Dev', 'x');
    expect(within(sheet()).getByRole('alert')).toHaveTextContent('Enter each amount as a number');
    type('Amount for Dev', '23');
    expect(within(sheet()).getByText('Adds up to the total')).toBeInTheDocument();
    await save();
    expect(sent().split).toEqual({ type: 'exact', parts: { t1: 30, t2: 15, t5: 23 } });
  });

  it('says what is missing, beside each field, and puts focus on the first', async () => {
    watchSaves();
    openNew();
    type('Date', '');
    for (const name of ['Quincy', 'Maren', 'Ezra', 'Dev']) tick(name);
    await save();
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      'Say what it was for.', 'Enter an amount above zero, such as 12.50.', 'Pick a date.', 'Tick at least one person.',
    ]);
    expect(within(sheet()).getByLabelText('What was it for?')).toHaveFocus();
    type('What was it for?', 'Taxi');
    expect(screen.queryByText('Say what it was for.')).not.toBeInTheDocument();
    await save();
    expect(within(sheet()).getByLabelText('Amount')).toHaveFocus();
    type('Amount', '12');
    await save();
    expect(within(sheet()).getByLabelText('Date')).toHaveFocus();
    type('Date', '2026-04-11');
    await save();
    expect(saveExpense).not.toHaveBeenCalled();
    tick('Quincy');
    await save();
    expect(sent().split).toEqual({ type: 'equal', among: ['t1'] });
  });

  it('keeps everything when the save fails, and saves again with the same id', async () => {
    watchSaves();
    saveExpense.mockResolvedValueOnce(fail('offline', "There's no connection."));
    openNew();
    fill();
    await save();
    expect(within(sheet()).getByRole('alert')).toHaveTextContent("Not saved. There's no connection.");
    expect(within(sheet()).getByLabelText('Amount')).toHaveValue('68');
    await save();
    expect(saveExpense.mock.calls[1][0].id).toBe(saveExpense.mock.calls[0][0].id);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on Cancel and saves nothing', () => {
    watchSaves();
    openNew();
    press('Cancel');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saveExpense).not.toHaveBeenCalled();
  });

  it('offers everyone on the account when the trip has no travelers yet', () => {
    openNew({ trips: [{ ...trip, travelers: [] }] });
    expect(within(sheet()).getAllByRole('checkbox')).toHaveLength(5);
  });

  it('falls back to the first traveler as payer when the account holder is not on the trip', async () => {
    watchSaves();
    openNew({ trips: [{ ...trip, travelers: ['t2', 't5'] }] });
    fill();
    await save();
    expect(sent().payer_id).toBe('t2');
  });
});

describe('an expense in another currency (#96)', () => {
  const quote: RateQuote = { rate: 1.085, date: '2026-04-10' };

  it('looks up the rate for the day, shows it before saving, and records it', async () => {
    watchSaves();
    vi.mocked(fetchRateOn).mockResolvedValue(quote);
    openNew();
    fill('68');
    type('Date', '2026-04-12');
    type('Currency', 'EUR');
    expect(await screen.findByText('About $73.78 at €1 = $1.0850, the rate from Apr 10, 2026. Saved with the expense.')).toBeInTheDocument();
    expect(vi.mocked(fetchRateOn).mock.calls.map((c) => c.slice(0, 3))).toEqual([['EUR', 'USD', '2026-04-12']]);
    await save();
    expect(sent()).toMatchObject({ currency: 'EUR', home_amount: 73.78, home_currency: 'USD', rate: 1.085, rate_date: '2026-04-10' });
  });

  it('waits for a rate that is on its way when Save is pressed', async () => {
    watchSaves();
    let answer: (q: RateQuote | null) => void = () => {};
    vi.mocked(fetchRateOn).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    openNew();
    fill('68');
    type('Currency', 'EUR');
    expect(screen.getByText('Looking up the rate…')).toBeInTheDocument();
    await save();
    expect(saveExpense).not.toHaveBeenCalled();
    expect(within(sheet()).getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await act(async () => answer(quote));
    await waitFor(() => expect(saveExpense).toHaveBeenCalledTimes(1));
    expect(sent().home_amount).toBe(73.78);
    expect(fetchRateOn).toHaveBeenCalledTimes(1);
  });

  it('saves without a rate when there is none, and says so', async () => {
    openNew();
    fill('95');
    type('Currency', 'EUR');
    expect(await screen.findByText(/Rate unavailable/)).toBeInTheDocument();
    await save();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Saved without a rate, so it is not in the totals yet.')).toBeInTheDocument();
    expect(row(/Van to dinner/)).toHaveTextContent('Rate unavailable');
  });

  it('takes a rate typed by hand, dated the day of the expense', async () => {
    watchSaves();
    openNew();
    fill('100');
    type('Currency', 'EUR');
    await screen.findByText(/Rate unavailable/);
    type('What €1 was worth in USD', '1.2');
    expect(screen.getByText(/About \$120.00 at €1 = \$1.2000/)).toBeInTheDocument();
    await save();
    expect(sent()).toMatchObject({ home_amount: 120, rate: 1.2, rate_date: '2026-04-20' });
  });

  it('refuses a typed rate that is not a number', async () => {
    watchSaves();
    openNew();
    fill('100');
    type('Currency', 'EUR');
    await screen.findByText(/Rate unavailable/);
    type('What €1 was worth in USD', 'lots');
    await save();
    expect(saveExpense).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the rate as a number, such as 1.0850.')).toBeInTheDocument();
    expect(within(sheet()).getByLabelText('What €1 was worth in USD')).toHaveFocus();
  });

  it('replaces a rate it found when a different one is typed', async () => {
    watchSaves();
    vi.mocked(fetchRateOn).mockResolvedValue(quote);
    openNew();
    fill('100');
    type('Currency', 'EUR');
    await screen.findByText(/About/);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Use a different rate' }));
    type('What €1 was worth in USD', '1.10');
    await save();
    expect(sent()).toMatchObject({ rate: 1.1, home_amount: 110 });
  });

  it('forgets a typed rate when the currency changes, because it was for the other one', async () => {
    watchSaves();
    openNew();
    fill('100');
    type('Currency', 'EUR');
    await screen.findByText(/Rate unavailable/);
    type('What €1 was worth in USD', '1.2');
    type('Currency', 'GBP');
    await screen.findByText(/Rate unavailable/);
    expect(within(sheet()).getByLabelText('What £1 was worth in USD')).toHaveValue('');
  });

  it('does not ask for a rate while the date is empty', () => {
    openNew();
    type('Date', '');
    type('Currency', 'EUR');
    expect(fetchRateOn).not.toHaveBeenCalled();
  });
});

describe('editing an expense (#96)', () => {
  const van = makeExpense({
    description: 'Van to dinner', amount: 68, currency: 'EUR', home_amount: 73.78, rate: 1.085, rate_date: '2026-04-10', spent_on: '2026-04-11',
    category: 'Rides', split: { type: 'shares', parts: { t1: 3, t2: 1, t5: 1 } },
  });

  it('opens on what was saved, and a new description keeps the recorded rate without asking for another', async () => {
    watchSaves();
    showLedger({ expenses: [van] });
    fireEvent.click(row(/Van to dinner/));
    expect(screen.getByRole('dialog', { name: 'Edit expense' })).toBeInTheDocument();
    expect(within(sheet()).getByLabelText('Category')).toHaveValue('Rides');
    type('What was it for?', 'Van back');
    await save();
    expect(sent()).toEqual({ ...van, description: 'Van back' });
    expect(fetchRateOn).not.toHaveBeenCalled();
  });

  it('converts a new amount at the recorded rate', async () => {
    watchSaves();
    showLedger({ expenses: [van] });
    fireEvent.click(row(/Van to dinner/));
    type('Amount', '100');
    await save();
    expect(sent()).toMatchObject({ amount: 100, home_amount: 108.5, rate: 1.085, rate_date: '2026-04-10' });
  });

  it('looks up a new rate when the date changes', async () => {
    watchSaves();
    vi.mocked(fetchRateOn).mockResolvedValue({ rate: 1.2, date: '2026-04-15' });
    showLedger({ expenses: [van] });
    fireEvent.click(row(/Van to dinner/));
    type('Date', '2026-04-15');
    await screen.findByText(/€1 = \$1.2000/);
    await save();
    expect(sent()).toMatchObject({ rate: 1.2, rate_date: '2026-04-15', home_amount: 81.6 });
  });

  it('opens the one with no rate from “Enter a rate”', async () => {
    showLedger({ expenses: [van, makeExpense({ description: 'Fado night', amount: 95, currency: 'EUR', home_amount: null })] });
    press('Enter a rate');
    expect(within(sheet()).getByLabelText('What was it for?')).toHaveValue('Fado night');
    await screen.findByText(/Rate unavailable/);
  });

  it('leaves an amount carried over with no payer out of the split, until someone is named', async () => {
    watchSaves();
    const opening = makeExpense({ description: 'Spent before', kind: 'opening', payer_id: null, split: null });
    showLedger({ expenses: [opening] });
    fireEvent.click(row(/Spent before/));
    expect(within(sheet()).queryByRole('group', { name: 'Split' })).not.toBeInTheDocument();
    type('Amount', '50');
    await save();
    expect(sent()).toMatchObject({ kind: 'opening', amount: 50, payer_id: null, split: null });
    fireEvent.click(row(/Spent before/));
    type('Paid by', 't2');
    await save();
    expect(sent()).toMatchObject({ payer_id: 't2', split: { type: 'equal', among: ['t1', 't2', 't3', 't5'] } });
  });

  it('keeps someone who has left the trip in the split they were in, and a currency the list does not have', async () => {
    watchSaves();
    const old = makeExpense({ description: 'Ferry', currency: 'THB', home_amount: 40, rate: 1, rate_date: '2026-04-10', payer_id: 't4', split: { type: 'equal', among: ['t4', 't1'] } });
    showLedger({ expenses: [old] });
    fireEvent.click(row(/Ferry/));
    expect(within(sheet()).getByRole('checkbox', { name: 'Iris' })).toBeChecked();
    await save();
    expect(sent()).toEqual(old);
  });
});

describe('deleting an expense (#96)', () => {
  /** Opens the taxi, moves it to euros and presses Save while the rate is still on its way. */
  async function saveWithoutAnAnswer() {
    let answer: (q: RateQuote | null) => void = () => {};
    vi.mocked(fetchRateOn).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    showLedger({ expenses: [makeExpense({ description: 'Taxi' })] });
    fireEvent.click(row(/Taxi/));
    type('Currency', 'EUR');
    await save();
    return () => act(async () => answer({ rate: 1.1, date: '2026-04-10' }));
  }

  it('cannot start while a save is waiting for its rate', async () => {
    const answer = await saveWithoutAnAnswer();
    expect(screen.getByRole('button', { name: 'Delete expense' })).toBeDisabled();
    await answer();
    expect(screen.getByText('Saved.')).toBeInTheDocument();
  });

  it('stays deleted when the form was closed on a save that was waiting for its rate', async () => {
    const answer = await saveWithoutAnAnswer();
    press('Cancel');
    fireEvent.click(row(/Taxi/));
    press('Delete expense');
    await act(async () => press('Delete'));
    await answer();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('asks first, and Keep it changes nothing', () => {
    showLedger({ expenses: [makeExpense({ description: 'Taxi', amount: 18 })] });
    fireEvent.click(row(/Taxi/));
    type('What was it for?', 'Taxi home');
    press('Delete expense');
    const ask = screen.getByRole('dialog', { name: 'Delete this expense?' });
    expect(within(ask).getByRole('button', { name: 'Keep it' })).toHaveFocus();
    // The form underneath is out of reach until this is answered.
    expect(screen.getByRole('dialog', { name: 'Edit expense' }).parentElement).toHaveAttribute('inert');
    expect(ask).toHaveTextContent('Taxi ($18.00). Balances will be recalculated. This can’t be undone.');
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('dialog', { name: 'Delete this expense?' })).not.toBeInTheDocument();
    expect(within(sheet()).getByLabelText('What was it for?')).toHaveValue('Taxi home');
  });

  it('removes it and says so', async () => {
    showLedger({ expenses: [makeExpense({ description: 'Taxi' })] });
    fireEvent.click(row(/Taxi/));
    press('Delete expense');
    await act(async () => press('Delete'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('No expenses yet')).toBeInTheDocument();
    expect(screen.getByText('Expense deleted.')).toBeInTheDocument();
  });

  it('says it is deleting while it is, and cannot be pressed twice', async () => {
    let answer: (r: Result<void>) => void = () => {};
    actions = { removeExpense: vi.fn().mockReturnValue(new Promise((resolve) => { answer = resolve; })) };
    showLedger({ expenses: [makeExpense({ description: 'Taxi' })] });
    fireEvent.click(row(/Taxi/));
    press('Delete expense');
    press('Delete');
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    await act(async () => answer(ok(undefined)));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says why when it was not deleted, and keeps the expense', async () => {
    actions = { removeExpense: vi.fn().mockResolvedValue(fail('offline', "There's no connection.")) };
    showLedger({ expenses: [makeExpense({ description: 'Taxi' })] });
    fireEvent.click(row(/Taxi/));
    press('Delete expense');
    await act(async () => press('Delete'));
    expect(within(screen.getByRole('dialog', { name: 'Delete this expense?' })).getByRole('alert')).toHaveTextContent("Not deleted. There's no connection.");
    expect(screen.getByText('Taxi')).toBeInTheDocument();
  });

  it('has nothing to delete while adding', () => {
    openNew();
    expect(screen.queryByRole('button', { name: 'Delete expense' })).not.toBeInTheDocument();
  });
});

describe('starting from a booking (#96)', () => {
  const booking = (over: Partial<Booking>): Booking => ({ category: 'flight', title: 'BA 501, Lisbon to London', status: 'done', cost: 890, ...over });
  const start = (bookings: Booking[], expenses: Expense[] = []) => {
    showLedger({ expenses, tripDetails: { [trip.id]: { itinerary: [], bookings, budget_breakdown: [], packing: [], documents: [] } } });
    press('Start from a booking');
  };

  it('fills in the description, amount, category, date and the booking’s travelers', async () => {
    watchSaves();
    start([booking({ travelers: ['t1', 't5'], travel_date: '2026-04-02' })]);
    press(/BA 501/);
    expect(screen.getByText(/Started from a booking/)).toHaveTextContent('BA 501, Lisbon to London.');
    expect(screen.getByText('The booking keeps its cost; this adds who paid and how it is split.')).toBeInTheDocument();
    await save();
    expect(sent()).toMatchObject({
      description: 'BA 501, Lisbon to London', amount: 890, currency: 'USD', category: 'Flights', spent_on: '2026-04-02',
      split: { type: 'equal', among: ['t1', 't5'] }, from_booking: true,
    });
  });

  it('uses everyone and today when the booking names nobody and is still ahead', async () => {
    watchSaves();
    start([booking({ travel_date: '2026-09-18', category: 'dining' })]);
    press(/BA 501/);
    await save();
    expect(sent()).toMatchObject({ category: 'Food', spent_on: '2026-04-20', split: { type: 'equal', among: ['t1', 't2', 't3', 't5'] } });
  });

  it('marks a booking that is in the ledger already, and can be closed', () => {
    start([booking({}), booking({ title: 'Hotel', cost: 300 })], [makeExpense({ description: 'BA 501, Lisbon to London', from_booking: true })]);
    const picker = screen.getByRole('dialog', { name: 'Start from a booking' });
    expect(within(picker).getByRole('button', { name: /BA 501/ })).toHaveTextContent('Already added');
    expect(within(picker).getByRole('button', { name: /Hotel/ })).not.toHaveTextContent('Already added');
    fireEvent.click(within(picker).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is not offered when no booking has a cost', () => {
    showLedger({ expenses: [], tripDetails: { [trip.id]: { itinerary: [], bookings: [booking({ cost: 0 })], budget_breakdown: [], packing: [], documents: [] } } });
    expect(screen.queryByRole('button', { name: 'Start from a booking' })).not.toBeInTheDocument();
  });
});
