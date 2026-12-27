import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AppContextModule from '../../app/AppContext';
import { fail, ok, type Result } from '../../lib/result';
import type { Settlement } from '../../lib/types';
import { makeExpense, makePayment } from '../../storybook/fixtures';
import { choose, press, showLedger, trip } from '../../storybook/ledgerHarness';

vi.mock('../../lib/clients/wikipedia', () => ({ fetchDestinationSummary: vi.fn().mockResolvedValue(null) }));
vi.mock('../../lib/clients/frankfurter', () => ({ fetchRates: vi.fn().mockResolvedValue(null), fetchRateOn: vi.fn().mockResolvedValue(null) }));

/** Actions a test replaces, so it can make one fail or look at what was sent. The rest of the app is real. */
let actions: Partial<ReturnType<typeof AppContextModule.useApp>> = {};
vi.mock('../../app/AppContext', async (original) => {
  const real = await original<typeof AppContextModule>();
  return { ...real, useApp: () => ({ ...real.useApp(), ...actions }) };
});

const recordPayment = vi.fn<(p: Settlement) => Promise<Result<void>>>();
const offline = fail('offline', "There's no connection.");

// Quincy paid 90 for three: Maren and Dev owe 30 each. Maren paid 20 for herself and Dev: Dev owes her 10.
const expenses = [
  makeExpense({ description: 'Dinner at Zé', amount: 90, split: { type: 'equal', among: ['t1', 't2', 't5'] } }),
  makeExpense({ description: 'Taxi', amount: 20, payer_id: 't2', split: { type: 'equal', among: ['t2', 't5'] } }),
];
const show = (initial: Parameters<typeof showLedger>[0] = {}, view = 'Balances') => showLedger({ expenses, ...initial }, view);
const owes = () => screen.getByRole('region', { name: 'Who owes whom' });
const balances = () => screen.getByRole('region', { name: 'Balances' });
const person = (name: string) => within(balances()).getByRole('button', { name: new RegExp(`^${name}`) });
const pressAsync = (within_: HTMLElement, name: string, at = 0) =>
  act(async () => { fireEvent.click(within(within_).getAllByRole('button', { name })[at]); });
/** The rows of the open table, as text by cell. */
const table = (name: string) => [...screen.getByRole('table', { name }).querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent));

beforeEach(() => {
  window.localStorage.clear();
  actions = {};
  recordPayment.mockReset().mockResolvedValue(ok(undefined));
});

describe('balances (#97)', () => {
  it('shows what each traveler paid, their share, and whether they are owed or owe', () => {
    show();
    expect(person('Quincy')).toHaveTextContent('Paid $90.00 · share $30.00');
    expect(person('Quincy')).toHaveTextContent('$60.00is owed');
    expect(person('Maren')).toHaveTextContent('$20.00owes');
    expect(person('Dev')).toHaveTextContent('$40.00owes');
    expect(person('Ezra')).toHaveTextContent('$0.00not in any split');
  });

  it('opens a traveler to the expenses behind the figure, which add up to it', () => {
    show({ settlements: [makePayment({ from_traveler: 't2', amount: 15 })] });
    expect(person('Maren')).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(person('Maren'));
    expect(person('Maren')).toHaveAttribute('aria-expanded', 'true');
    expect(table('Expenses behind Maren’s balance')).toEqual([
      ['Expense', 'Paid', 'Share', 'Net'],
      ['Dinner at Zé', '–', '$30.00', '-$30.00'],
      ['Taxi', '$20.00', '$10.00', '$10.00'],
      ['Payment made', '–', '–', '$15.00'],
      ['Total', '$20.00', '$40.00', '-$5.00'],
    ]);
    fireEvent.click(person('Quincy'));
    expect(table('Expenses behind Quincy’s balance')).toContainEqual(['Payment received', '–', '–', '-$15.00']);
    fireEvent.click(person('Maren'));
    expect(screen.queryByRole('table', { name: /Maren/ })).not.toBeInTheDocument();
  });

  it('says that a traveler with nothing left to pay is square', () => {
    show({ settlements: [makePayment({ from_traveler: 't2', amount: 20 })] });
    expect(person('Maren')).toHaveTextContent('$0.00square');
  });

  it('is empty until an expense has a split', () => {
    show({ expenses: [makeExpense({ kind: 'opening', payer_id: null, split: null })] });
    expect(screen.getByText('Nothing to balance yet')).toBeInTheDocument();
    press('Add expense');
    expect(screen.getByRole('dialog', { name: 'Add an expense' })).toBeInTheDocument();
  });

  it('names an expense that is not in the balances because it has no rate', () => {
    show({ expenses: [...expenses, makeExpense({ description: 'Fado night', amount: 95, currency: 'EUR', home_amount: null })] });
    expect(screen.getByText(/Fado night \(€95.00\) is left out of totals and balances/)).toBeInTheDocument();
  });

  it('is beside the expenses too, for a wide screen', () => {
    show({}, 'Expenses');
    const aside = screen.getByRole('complementary', { name: 'Balances' });
    expect(aside).toHaveTextContent('Dev pays Quincy');
    expect(aside).toHaveTextContent('Paid $90.00 · share $30.00');
  });

  it('is not beside an empty list', () => {
    show({ expenses: [] }, 'Expenses');
    expect(screen.queryByRole('complementary', { name: 'Balances' })).not.toBeInTheDocument();
  });
});

describe('settling up (#97)', () => {
  it('suggests who pays whom, and says it is only a record', () => {
    show();
    expect(within(owes()).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      expect.stringContaining('Dev pays Quincy$40.00'), expect.stringContaining('Maren pays Quincy$20.00'),
    ]);
    expect(owes()).toHaveTextContent('A record only. Airtight never moves money.');
  });

  it('records a payment when it is marked as paid, says no money was moved, and can undo it', async () => {
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    expect(screen.getByText('Recorded. No money was moved.')).toBeInTheDocument();
    expect(owes()).not.toHaveTextContent('Dev pays Quincy');
    const past = screen.getByRole('region', { name: 'Payments recorded' });
    expect(past).toHaveTextContent('Dev paid QuincyRecorded Apr 20$40.00');
    await pressAsync(past, 'Undo: Dev paid Quincy');
    expect(screen.getByText('Payment removed.')).toBeInTheDocument();
    expect(owes()).toHaveTextContent('Dev pays Quincy');
    expect(screen.queryByRole('region', { name: 'Payments recorded' })).not.toBeInTheDocument();
  });

  it('says everyone is square once every payment is recorded', async () => {
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    await pressAsync(owes(), 'Mark as paid: Maren pays Quincy');
    expect(owes()).toHaveTextContent('Everyone is square');
    expect(owes()).toHaveTextContent('No payments are needed.');
  });

  it('sends one row with who, how much, in what and on which day', async () => {
    actions = { recordPayment };
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    expect(recordPayment).toHaveBeenCalledWith({
      id: expect.stringMatching(/^[0-9a-f]{8}-/) as string, trip_id: trip.id, from_traveler: 't5', to_traveler: 't1', amount: 40, currency: 'USD', paid_on: '2026-04-20',
    });
  });

  it('shows nothing as paid when it did not go through, and Try again sends the same payment', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValueOnce(offline);
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    expect(screen.getByRole('alert')).toHaveTextContent("Not recorded. There's no connection.");
    expect(owes()).toHaveTextContent('Dev pays Quincy');
    await act(async () => press('Try again'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(recordPayment.mock.calls[1]).toEqual(recordPayment.mock.calls[0]);
  });

  it('sends the same payment when the button is pressed again in place of Try again, and a new one for another', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValue(offline);
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    await pressAsync(owes(), 'Mark as paid: Maren pays Quincy');
    const ids = recordPayment.mock.calls.map(([p]) => p.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('keeps the id of a payment that failed while others are recorded, so a lost reply is not recorded twice', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValueOnce(offline);
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    await pressAsync(owes(), 'Mark as paid: Maren pays Quincy');
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    const ids = recordPayment.mock.calls.map(([p]) => p.id);
    expect(ids[2]).toBe(ids[0]);
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('keeps that id after the Budget tab was left and opened again', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValue(offline);
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    fireEvent.click(screen.getByRole('tab', { name: /^Overview/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^Budget/ }));
    choose('Balances');
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    expect(recordPayment.mock.calls[1][0].id).toBe(recordPayment.mock.calls[0][0].id);
  });

  it('uses a new id when the lost payment turns up on a reload, because that one is recorded', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValueOnce(offline);
    show();
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    const lost = recordPayment.mock.calls[0][0];
    actions = { recordPayment, settlements: [{ ...lost, amount: 10 }] };
    choose('Expenses');
    choose('Balances');
    await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    expect(recordPayment.mock.calls[1][0].id).not.toBe(lost.id);
  });

  it('uses a new id once the payment went through, so a later one does not replace it', async () => {
    actions = { recordPayment };
    recordPayment.mockResolvedValueOnce(offline);
    show();
    for (let i = 0; i < 3; i += 1) await pressAsync(owes(), 'Mark as paid: Dev pays Quincy');
    const ids = recordPayment.mock.calls.map(([p]) => p.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('ignores a second press while the first is out', async () => {
    let answer: (r: Result<void>) => void = () => {};
    recordPayment.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    actions = { recordPayment };
    show();
    const button = within(owes()).getByRole('button', { name: 'Mark as paid: Dev pays Quincy' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await act(async () => answer(ok(undefined)));
    expect(recordPayment).toHaveBeenCalledTimes(1);
  });

  it('says why when a payment could not be undone', async () => {
    const removePayment = vi.fn().mockResolvedValue(offline);
    actions = { removePayment };
    show({ settlements: [makePayment({})] });
    await pressAsync(screen.getByRole('region', { name: 'Payments recorded' }), 'Undo: Maren paid Quincy');
    expect(screen.getByRole('alert')).toHaveTextContent("Not removed. There's no connection.");
    await act(async () => press('Try again'));
    expect(removePayment).toHaveBeenCalledTimes(2);
  });

  it('records a new payment after a failed undo of one just like it, rather than the old one again', async () => {
    actions = { recordPayment, removePayment: vi.fn().mockResolvedValue(offline) };
    const old = makePayment({ from_traveler: 't2', amount: 10 });
    show({ expenses: [makeExpense({ amount: 40 })], settlements: [old] });
    await pressAsync(screen.getByRole('region', { name: 'Payments recorded' }), 'Undo: Maren paid Quincy');
    await pressAsync(owes(), 'Mark as paid: Maren pays Quincy');
    expect(recordPayment.mock.calls[0][0]).toMatchObject({ from_traveler: 't2', amount: 10 });
    expect(recordPayment.mock.calls[0][0].id).not.toBe(old.id);
  });
});
