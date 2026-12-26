import { describe, expect, it } from 'vitest';
import { allocate, homeAmountAt, involves, ledgerFor, priced, shareOut, spentByTrip, splitTravelers } from './ledger';
import type { Expense, Settlement } from './types';

const trip = { id: 'tr-1', travelers: ['t1', 't2', 't3'], budget_currency: 'USD' };
let n = 0;
const expense = (over: Partial<Expense> = {}): Expense => {
  n += 1;
  const amount = over.amount ?? 90;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, trip_id: 'tr-1', kind: 'expense',
    description: 'Dinner', amount, currency: 'USD', spent_on: '2026-09-13', category: 'Food',
    payer_id: 't1', split: { type: 'equal', among: ['t1', 't2', 't3'] },
    home_amount: amount, home_currency: 'USD', rate: null, rate_date: null, from_booking: false, ...over,
  };
};
const euros = (over: Partial<Expense> = {}) =>
  expense({ amount: 68, currency: 'EUR', home_amount: 73.78, rate: 1.085, rate_date: '2026-09-11', ...over });
const paid = (from: string, to: string, amount: number): Settlement => ({
  id: '00000000-0000-4000-8000-00000000000f', trip_id: 'tr-1', from_traveler: from, to_traveler: to,
  amount, currency: 'USD', paid_on: '2026-09-19',
});
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const netOf = (l: ReturnType<typeof ledgerFor>) => Object.fromEntries(l.balances.map((b) => [b.id, b.net]));

describe('allocate', () => {
  it('splits 100.00 three ways into parts that add up to 100.00, the same way every time', () => {
    const parts = allocate(10000, { t1: 1, t2: 1, t3: 1 });
    expect(parts).toEqual({ t1: 3334, t2: 3333, t3: 3333 });
    // Postgres does not keep the order of a JSON object's keys, so the order must not matter.
    expect(allocate(10000, { t3: 1, t1: 1, t2: 1 })).toEqual(parts);
  });

  it('gives the cents left over to the largest remainders first', () => {
    // 100 by 3:2:2 is 42.86, 28.57 and 28.57.
    expect(allocate(100, { t1: 3, t2: 2, t3: 2 })).toEqual({ t1: 43, t2: 29, t3: 28 });
    expect(allocate(101, { t1: 2, t2: 3 })).toEqual({ t1: 40, t2: 61 });
  });

  it('always adds up, for amounts far past what a multiplied number can hold', () => {
    for (const total of [1, 2, 7, 999, 100001, 900719925474099]) {
      expect(sum(Object.values(allocate(total, { a: 3, b: 7, c: 11, d: 900719925474 })))).toBe(total);
    }
  });
});

describe('shareOut', () => {
  it('shares an amount equally, by share and by exact amounts, each to the cent', () => {
    expect(shareOut({ type: 'equal', among: ['t1', 't2'] }, 101, 'USD')).toEqual({ t1: 51, t2: 50 });
    expect(shareOut({ type: 'shares', parts: { t1: 3, t2: 1 } }, 8900, 'USD')).toEqual({ t1: 6675, t2: 2225 });
    expect(shareOut({ type: 'exact', parts: { t1: 60.1, t2: 7.9 } }, 6800, 'EUR')).toEqual({ t1: 6010, t2: 790 });
  });

  it('spreads a converted total in proportion to the exact amounts', () => {
    const shares = shareOut({ type: 'exact', parts: { t1: 34, t2: 34 } }, 7379, 'EUR');
    expect(shares).toEqual({ t1: 3690, t2: 3689 });
  });
});

describe('homeAmountAt', () => {
  it('converts at a rate and rounds to the home currency\'s smallest unit', () => {
    expect(homeAmountAt(68, 1.085, 'USD')).toBe(73.78);
    expect(homeAmountAt(0.5, 1.01, 'USD')).toBe(0.51); // 0.505, which binary arithmetic holds as a hair less
    expect(homeAmountAt(10, 161.237, 'JPY')).toBe(1612);
  });
});

describe('who is on an expense', () => {
  it('is its payer and everyone in its split', () => {
    const e = expense({ payer_id: 't1', split: { type: 'shares', parts: { t2: 1 } } });
    expect(splitTravelers(e)).toEqual(['t2']);
    expect(['t1', 't2', 't3'].filter((id) => involves(e, id))).toEqual(['t1', 't2']);
    expect(splitTravelers(expense())).toEqual(['t1', 't2', 't3']);
    expect(splitTravelers(expense({ kind: 'opening', payer_id: null, split: null }))).toEqual([]);
  });
});

describe('ledgerFor', () => {
  it('reads each traveler\'s paid, share and net, which come to zero together', () => {
    const l = ledgerFor(trip, [
      expense({ amount: 100 }),
      euros({ payer_id: 't2', split: { type: 'shares', parts: { t1: 3, t2: 1, t3: 1 } } }),
      expense({ amount: 45, payer_id: 't3', split: { type: 'equal', among: ['t2', 't3'] } }),
    ], []);
    expect(l.total).toBe(10000 + 7378 + 4500);
    expect(l.balances.map(({ id, paid: p, share, net }) => ({ id, p, share, net }))).toEqual([
      { id: 't1', p: 10000, share: 3334 + 4427, net: 10000 - 7761 },
      { id: 't2', p: 7378, share: 3333 + 1476 + 2250, net: 7378 - 7059 },
      { id: 't3', p: 4500, share: 3333 + 1475 + 2250, net: 4500 - 7058 },
    ]);
    expect(sum(l.balances.map((b) => b.net))).toBe(0);
  });

  it('lists the expenses behind a balance, and they add up to it', () => {
    const l = ledgerFor(trip, [expense({ amount: 100 }), expense({ amount: 20, payer_id: 't2', split: { type: 'equal', among: ['t2'] } })], [paid('t3', 't1', 10)]);
    for (const b of l.balances) expect(sum(b.lines.map((x) => x.net)) + b.settled).toBe(b.net);
    expect(l.balances[0].lines).toHaveLength(1);
    expect(l.balances[2]).toMatchObject({ settled: 1000, net: -2333 });
  });

  it('suggests payments that leave everyone square', () => {
    const expenses = [expense({ amount: 100 }), expense({ amount: 61.37, payer_id: 't2' })];
    const before = ledgerFor(trip, expenses, []);
    expect(before.payments.length).toBeGreaterThan(0);
    const after = ledgerFor(trip, expenses, before.payments.map((p) => paid(p.from, p.to, p.amount / 100)));
    expect(netOf(after)).toEqual({ t1: 0, t2: 0, t3: 0 });
    expect(after.payments).toEqual([]);
  });

  it('has the one who owes most pay the one owed most, and settles a tie by traveler', () => {
    const four = { ...trip, travelers: ['t1', 't2', 't3', 't4'] };
    const l = ledgerFor(four, [
      expense({ amount: 80, split: { type: 'exact', parts: { t3: 50, t4: 30 } } }),
      expense({ amount: 20, payer_id: 't2', split: { type: 'equal', among: ['t4'] } }),
    ], []);
    expect(l.payments).toEqual([
      { from: 't3', to: 't1', amount: 5000 },
      { from: 't4', to: 't1', amount: 3000 },
      { from: 't4', to: 't2', amount: 2000 },
    ]);
  });

  it('leaves an expense with no rate out of totals and balances, and names it', () => {
    const fado = euros({ description: 'Fado night', home_amount: null, rate: null, rate_date: null });
    const l = ledgerFor(trip, [expense(), fado], []);
    expect(l.total).toBe(9000);
    expect(l.unconverted).toEqual([fado]);
    expect(l.rows[1]).toMatchObject({ home: null, shares: {} });
    expect(l.balances.every((b) => b.lines.length === 1)).toBe(true);
  });

  it('does not count a home amount kept in a currency that is not the trip\'s', () => {
    const l = ledgerFor({ ...trip, budget_currency: 'GBP' }, [euros()], []);
    expect(l.total).toBe(0);
    expect(l.unconverted).toHaveLength(1);
  });

  it('counts an opening entry with no payer toward spent and keeps it out of balances', () => {
    const l = ledgerFor(trip, [expense({ kind: 'opening', payer_id: null, split: null, amount: 640, category: 'Other' })], []);
    expect(l.total).toBe(64000);
    expect(l.byCategory).toEqual({ Other: 64000 });
    expect(l.balances.every((b) => b.net === 0 && b.lines.length === 0)).toBe(true);
  });

  it('keeps the recorded rate: a changed description changes no figure', () => {
    const e = euros();
    expect(ledgerFor(trip, [{ ...e, description: 'Van' }], []).total).toBe(ledgerFor(trip, [e], []).total);
  });

  it('totals each category, reads one trip at a time, and works in whole yen', () => {
    const l = ledgerFor(trip, [expense(), expense({ amount: 10, category: 'Transport' }), expense({ trip_id: 'tr-2' }), expense({ amount: 1.1 })], [
      { ...paid('t1', 't2', 5), trip_id: 'tr-2' }, { ...paid('t1', 't2', 5), currency: 'EUR' },
    ]);
    expect(l.byCategory).toEqual({ Food: 9110, Transport: 1000 });
    expect(l.balances.every((b) => b.settled === 0)).toBe(true);
    const yen = expense({ amount: 1000, currency: 'JPY', home_currency: 'JPY' });
    expect(ledgerFor({ ...trip, budget_currency: 'JPY' }, [yen], []).rows[0].shares).toEqual({ t1: 334, t2: 333, t3: 333 });
  });

  it('keeps someone who is on an expense but no longer on the trip, so balances still come to zero', () => {
    const l = ledgerFor({ ...trip, travelers: ['t1'] }, [expense()], [paid('t9', 't1', 1)]);
    expect(l.balances.map((b) => b.id)).toEqual(['t1', 't2', 't3', 't9']);
    expect(sum(l.balances.map((b) => b.net))).toBe(0);
  });
});

describe('spentByTrip', () => {
  it('is each trip\'s ledger total in its own currency, and 0 for a trip with no expenses', () => {
    const trips = [trip, { ...trip, id: 'tr-2', budget_currency: 'JPY' }, { ...trip, id: 'tr-3' }];
    const yen = expense({ trip_id: 'tr-2', amount: 1200, currency: 'JPY', home_currency: 'JPY' });
    expect(spentByTrip(trips, [expense({ amount: 0.1 }), expense({ amount: 0.2 }), yen])).toEqual({
      'tr-1': 0.3, 'tr-2': 1200, 'tr-3': 0,
    });
  });
});

describe('priced', () => {
  const euros = expense({ amount: 68, currency: 'EUR', home_amount: null });

  it('records the home amount with the rate and the day it is from', () => {
    expect(priced(euros, 'USD', { rate: 1.085, date: '2026-09-11' }))
      .toMatchObject({ amount: 68, home_amount: 73.78, home_currency: 'USD', rate: 1.085, rate_date: '2026-09-11' });
  });

  it('records no home amount when there is no rate, rather than a guess', () => {
    const old = { ...euros, home_amount: 73.78, rate: 1.085, rate_date: '2026-09-11' };
    expect(priced(old, 'USD', null)).toMatchObject({ home_amount: null, rate: null, rate_date: null });
  });

  it('needs no rate in the trip’s own currency', () => {
    expect(priced({ ...euros, currency: 'USD' }, 'USD', { rate: 9, date: '2026-09-11' }))
      .toMatchObject({ home_amount: 68, rate: null, rate_date: null });
  });
});
