import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryPort } from './memoryPort';
import type { Result } from './result';
import { readExpenses, readSettlements } from './rows';
import { createSupabasePort } from './supabasePort';
import type { Expense, Settlement } from './types';

const expense: Expense = {
  id: '6f1c2a1e-52b1-4b63-9d0c-0c3f0a1f0001', trip_id: 'tr-1', kind: 'expense',
  description: 'Van to dinner', amount: 68, currency: 'EUR', spent_on: '2026-09-13', category: 'Transport',
  payer_id: 't1', split: { type: 'shares', parts: { t1: 3, t2: 1 } },
  home_amount: 73.78, home_currency: 'USD', rate: 1.085, rate_date: '2026-09-11', from_booking: false,
};
const settlement: Settlement = {
  id: '6f1c2a1e-52b1-4b63-9d0c-0c3f0a1f0002', trip_id: 'tr-1',
  from_traveler: 't2', to_traveler: 't1', amount: 100, currency: 'USD', paid_on: '2026-09-19',
};
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
}

/** A Supabase client holding one table's rows, serving at most 1,000 a request as the real API does. */
function fakeClient(rows: unknown[], error: { message: string } | null = null) {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const from = (table: string) => {
    let page: [number, number] = [0, 999];
    const chain: Record<string, unknown> = {
      then: (cb: (v: unknown) => unknown) =>
        Promise.resolve(cb({ data: error ? null : rows.slice(page[0], Math.min(page[1] + 1, page[0] + 1000)), error })),
    };
    for (const method of ['select', 'eq', 'order', 'range', 'upsert', 'delete']) {
      chain[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        if (method === 'range') page = args as [number, number];
        return chain;
      };
    }
    return chain;
  };
  return { port: createSupabasePort({ from } as unknown as SupabaseClient), calls };
}

afterEach(() => vi.restoreAllMocks());

describe('reading ledger rows', () => {
  it('keeps what reads and names what does not, dropping the bookkeeping columns', () => {
    const row = { ...expense, user_id: 'u1', created_at: '2026-09-13T20:00:00Z' };
    expect(readExpenses([row, { ...row, amount: 'lots' }])).toEqual({
      value: [expense],
      unreadable: [{ table: 'expenses', id: expense.id, path: 'amount', message: expect.any(String) }],
    });
    expect(readSettlements([{ ...settlement, user_id: 'u1' }, null])).toMatchObject({
      value: [settlement], unreadable: [{ table: 'settlements' }],
    });
  });
});

describe('the ledger through Supabase', () => {
  it('reads every expense, past the 1,000 rows one request returns', async () => {
    const { port, calls } = fakeClient(Array.from({ length: 1001 }, (_, n) => ({ ...expense, id: id(n) })));
    expect(unwrap(await port.fetchExpenses('u1')).value).toHaveLength(1001);
    expect(calls.filter((c) => c.method === 'range').map((c) => c.args)).toEqual([[0, 999], [1000, 1999]]);
    expect(calls).toContainEqual({ table: 'expenses', method: 'eq', args: ['user_id', 'u1'] });
  });

  it('reads the recorded payments', async () => {
    const { port } = fakeClient([settlement]);
    expect(unwrap(await port.fetchSettlements('u1'))).toEqual({ value: [settlement], unreadable: [] });
  });

  it('says a read failed instead of returning an empty ledger', async () => {
    const { port } = fakeClient([], { message: 'down' });
    expect(await port.fetchExpenses('u1')).toEqual({ ok: false, error: { code: 'read_failed', message: 'down' } });
  });

  it('saves one expense as one row, found again by its id', async () => {
    const { port, calls } = fakeClient([]);
    expect(await port.upsertExpense('u1', expense)).toEqual({ ok: true, data: undefined });
    expect(calls).toEqual([
      { table: 'expenses', method: 'upsert', args: [{ ...expense, user_id: 'u1' }, { onConflict: 'id,user_id' }] },
    ]);
  });

  it('refuses an expense that does not add up before any network call', async () => {
    const { port, calls } = fakeClient([]);
    const bad: Expense = { ...expense, split: { type: 'exact', parts: { t1: 1 } } };
    expect(await port.upsertExpense('u1', bad)).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(await port.upsertSettlement('u1', { ...settlement, amount: -1 })).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(calls).toEqual([]);
  });

  it('records a payment and takes it back by id', async () => {
    const { port, calls } = fakeClient([]);
    await port.upsertSettlement('u1', settlement);
    await port.deleteSettlement('u1', settlement.id);
    await port.deleteExpense('u1', expense.id);
    expect(calls.filter((c) => c.method === 'upsert')).toEqual([
      { table: 'settlements', method: 'upsert', args: [{ ...settlement, user_id: 'u1' }, { onConflict: 'id,user_id' }] },
    ]);
    expect(calls.filter((c) => c.method === 'delete').map((c) => c.table)).toEqual(['settlements', 'expenses']);
    expect(calls).toContainEqual({ table: 'expenses', method: 'eq', args: ['id', expense.id] });
    expect(calls).toContainEqual({ table: 'settlements', method: 'eq', args: ['user_id', 'u1'] });
  });

  it('says there is no connection when a write never reached the server', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { port } = fakeClient([], { message: 'TypeError: Failed to fetch' });
    expect(await port.deleteExpense('u1', 'x')).toMatchObject({ ok: false, error: { code: 'offline' } });
  });
});

describe('the ledger in memory', () => {
  it('reads back what was saved, and saving the same id again replaces it', async () => {
    const port = createMemoryPort();
    await port.upsertExpense('u1', expense);
    await port.upsertExpense('u1', { ...expense, id: id(2), payer_id: 't2' });
    await port.upsertExpense('u1', { ...expense, description: 'Van home' });
    expect(unwrap(await port.fetchExpenses('u1')).value.map((e) => [e.description, e.payer_id])).toEqual([
      ['Van home', 't1'], ['Van to dinner', 't2'],
    ]);
    await port.deleteExpense('u1', expense.id);
    expect(unwrap(await port.fetchExpenses('u1')).value).toHaveLength(1);
  });

  it('holds recorded payments', async () => {
    const port = createMemoryPort({ expenses: [expense], settlements: [settlement] });
    await port.upsertSettlement('u1', settlement);
    expect(unwrap(await port.fetchSettlements('u1')).value).toEqual([settlement]);
    await port.deleteSettlement('u1', settlement.id);
    expect(unwrap(await port.fetchSettlements('u1')).value).toEqual([]);
  });

  it('refuses what the real one refuses', async () => {
    const port = createMemoryPort();
    expect(await port.upsertExpense('u1', { ...expense, amount: 0 })).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(await port.upsertSettlement('u1', { ...settlement, to_traveler: 't2' })).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it('fails every ledger call when it is told to fail', async () => {
    const failWith = { code: 'offline' as const, message: "There's no connection." };
    const port = createMemoryPort({ failWith });
    for (const r of await Promise.all([
      port.fetchExpenses('u1'), port.fetchSettlements('u1'), port.upsertExpense('u1', expense),
      port.deleteExpense('u1', 'x'), port.upsertSettlement('u1', settlement), port.deleteSettlement('u1', 'x'),
    ])) expect(r).toEqual({ ok: false, error: failWith });
  });
});
