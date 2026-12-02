// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseInboxStore } from './supabaseInboxStore.ts';

/** Records each call on the chain: from(table).op(args).eq(col, value)…, and answers with `result`. */
function fakeClient(result: { data?: unknown; error?: unknown } = {}) {
  const calls: unknown[][] = [];
  const answer = { data: null, error: null, ...result };
  const client = {
    from(table: string) {
      calls.push(['from', table]);
      const chain: Record<string, unknown> = {};
      for (const op of ['select', 'upsert', 'update', 'eq', 'neq']) {
        chain[op] = (...args: unknown[]) => { calls.push([op, ...args]); return chain; };
      }
      chain['maybeSingle'] = async () => answer;
      chain['then'] = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(answer).then(res, rej);
      return chain;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('supabaseInboxStore', () => {
  it('finds the user a token belongs to, or nobody', async () => {
    expect(await supabaseInboxStore(fakeClient({ data: { user_id: 'u1' } }).client).userIdForToken('abc')).toBe('u1');
    expect(await supabaseInboxStore(fakeClient({ data: null }).client).userIdForToken('abc')).toBeNull();
  });

  it('lists the active trips of one user with the columns the model is shown', async () => {
    const { client, calls } = fakeClient({ data: [{ id: 't1' }] });
    expect(await supabaseInboxStore(client).activeTrips('u1')).toEqual([{ id: 't1' }]);
    expect(calls).toEqual([
      ['from', 'trips'],
      ['select', 'id,destination,country,start_date,end_date,date_approx,stage'],
      ['eq', 'user_id', 'u1'],
      ['neq', 'stage', 'archived'],
    ]);
  });

  it('offers no trips when they cannot be read', async () => {
    expect(await supabaseInboxStore(fakeClient({ data: null, error: { message: 'x' } }).client).activeTrips('u1')).toEqual([]);
  });

  it('starts an item as parsing, replacing a row that holds no reading', async () => {
    const { client, calls } = fakeClient({ data: null });
    const result = await supabaseInboxStore(client).startItem({
      id: 'msg-1', userId: 'u1', source: 'email', subject: 'S', from: 'a@b.c', receivedAt: '2026-04-25T00:00:00.000Z',
    });
    expect(result).toEqual({ ok: true, data: { alreadyParsed: false } });
    expect(calls).toEqual([
      ['from', 'inbox_items'], ['select', 'parsed'], ['eq', 'id', 'msg-1'], ['eq', 'user_id', 'u1'],
      ['from', 'inbox_items'],
      ['upsert', {
        id: 'msg-1', user_id: 'u1', source: 'email', subject: 'S', from_address: 'a@b.c',
        received_ago: '2026-04-25T00:00:00.000Z', status: 'parsing', parsed: null, vendor: null,
        suggested_trip: null, suggested_confidence: null, note: null,
      }, { onConflict: 'id,user_id' }],
    ]);
  });

  it('also restarts a row that exists but holds no reading, such as one parsing or left for review', async () => {
    const { client, calls } = fakeClient({ data: { parsed: null } });
    const result = await supabaseInboxStore(client).startItem({ id: 'i', userId: 'u', source: 'email', subject: 's', from: 'f', receivedAt: 'r' });
    expect(result).toEqual({ ok: true, data: { alreadyParsed: false } });
    expect(calls.some((c) => c[0] === 'upsert')).toBe(true);
  });

  it('leaves a row that already holds a reading alone, and says so', async () => {
    const { client, calls } = fakeClient({ data: { parsed: { type: 'flight' } } });
    const result = await supabaseInboxStore(client).startItem({ id: 'i', userId: 'u', source: 'email', subject: 's', from: 'f', receivedAt: 'r' });
    expect(result).toEqual({ ok: true, data: { alreadyParsed: true } });
    expect(calls.some((c) => c[0] === 'upsert')).toBe(false);
  });

  it('finishes an item for its owner only', async () => {
    const { client, calls } = fakeClient();
    const update = { status: 'needs_review', note: 'n' } as const;
    expect(await supabaseInboxStore(client).finishItem('u1', 'msg-1', update)).toEqual({ ok: true, data: null });
    expect(calls).toEqual([['from', 'inbox_items'], ['update', update], ['eq', 'id', 'msg-1'], ['eq', 'user_id', 'u1']]);
  });

  it('reports a failed write as a result, without the database’s own message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client } = fakeClient({ error: { message: 'secret detail' } });
    const store = supabaseInboxStore(client);
    const start = await store.startItem({ id: 'i', userId: 'u', source: 'email', subject: 's', from: 'f', receivedAt: 'r' });
    const finish = await store.finishItem('u', 'i', { status: 'needs_review', note: 'n' });
    for (const result of [start, finish]) {
      expect(result).toEqual({ ok: false, error: { code: 'write_failed', message: expect.not.stringContaining('secret') } });
    }
  });
});
