import { describe, expect, it } from 'vitest';
import { expenseSchema, settlementSchema } from './schemas';
import type { Expense, Settlement } from './types';

const expense: Expense = {
  id: '6f1c2a1e-52b1-4b63-9d0c-0c3f0a1f0001', trip_id: 'tr-1', kind: 'expense',
  description: 'Van to dinner', amount: 68, currency: 'EUR', spent_on: '2026-09-13', category: 'Transport',
  payer_id: 't1', split: { type: 'equal', among: ['t1', 't2'] },
  home_amount: 73.78, home_currency: 'USD', rate: 1.085, rate_date: '2026-09-11', from_booking: false,
};
const settlement: Settlement = {
  id: '6f1c2a1e-52b1-4b63-9d0c-0c3f0a1f0002', trip_id: 'tr-1',
  from_traveler: 't2', to_traveler: 't1', amount: 100, currency: 'USD', paid_on: '2026-09-19',
};
/** The path of the first thing wrong with an expense, or null when it is fine. */
const problem = (over: Partial<Record<keyof Expense, unknown>>) => {
  const parsed = expenseSchema.safeParse({ ...expense, ...over });
  return parsed.success ? null : parsed.error.issues[0].path.join('.');
};

describe('an expense', () => {
  it('parses each kind of split', () => {
    expect(problem({})).toBeNull();
    expect(problem({ split: { type: 'shares', parts: { t1: 3, t2: 1 } } })).toBeNull();
    expect(problem({ split: { type: 'exact', parts: { t1: 60.1, t2: 7.9 } } })).toBeNull();
  });

  it('is refused when its exact amounts do not add up to the total', () => {
    expect(problem({ split: { type: 'exact', parts: { t1: 30, t2: 30 } } })).toBe('split.parts');
  });

  it('is refused when it is split between nobody', () => {
    expect(problem({ split: { type: 'equal', among: [] } })).toBe('split.among');
    expect(problem({ split: { type: 'shares', parts: {} } })).toBe('split.parts');
    expect(problem({ split: { type: 'shares', parts: { t1: 0 } } })).toBe('split.parts.t1');
  });

  it('is refused when it names the same traveler twice', () => {
    expect(problem({ split: { type: 'equal', among: ['t1', 't1'] } })).toBe('split.among');
  });

  it('is refused with no description, no amount, or a currency that is not a code', () => {
    expect(problem({ description: '  ' })).toBe('description');
    expect(problem({ amount: 0 })).toBe('amount');
    expect(problem({ currency: 'euro' })).toBe('currency');
  });

  it('must say who paid and how it is split, unless it is an opening entry', () => {
    expect(problem({ payer_id: null, split: null })).toBe('payer_id');
    expect(problem({ kind: 'opening', payer_id: null, split: null })).toBeNull();
    expect(problem({ kind: 'opening', payer_id: null })).toBe('payer_id');
  });

  it('is saved with no home amount when there is no rate, and never with half of a conversion', () => {
    expect(problem({ home_amount: null, rate: null, rate_date: null })).toBeNull();
    expect(problem({ rate: null })).toBe('home_amount');
    expect(problem({ home_amount: null })).toBe('home_amount');
    expect(problem({ rate_date: null })).toBe('home_amount');
  });

  it('in the home currency has its own amount as the home amount, and no rate', () => {
    expect(problem({ currency: 'USD', home_amount: 68, rate: null, rate_date: null })).toBeNull();
    expect(problem({ currency: 'USD', home_amount: 67, rate: null, rate_date: null })).toBe('home_amount');
    expect(problem({ currency: 'USD', home_amount: 68 })).toBe('home_amount');
  });

  it('accepts an id Postgres made from a hash, which is not a random UUID', () => {
    expect(problem({ id: 'd41d8cd9-8f00-b204-e980-0998ecf8427e' })).toBeNull();
    expect(problem({ id: 'e1' })).toBe('id');
  });
});

describe('a recorded payment', () => {
  it('parses, and is refused when somebody pays themselves', () => {
    expect(settlementSchema.safeParse(settlement).success).toBe(true);
    expect(settlementSchema.safeParse({ ...settlement, to_traveler: 't2' }).success).toBe(false);
    expect(settlementSchema.safeParse({ ...settlement, amount: 0 }).success).toBe(false);
  });
});
