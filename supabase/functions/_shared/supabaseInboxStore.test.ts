// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseInboxStore } from './supabaseInboxStore.ts';

/**
 * Records each call on the chain, from(table).op(args)..., and answers each query with the next
 * of `results` (the last one repeats), so a function that makes several queries can be scripted.
 */
function fakeClient(...results: { data?: unknown; error?: unknown }[]) {
  const calls: unknown[][] = [];
  let next = 0;
  const client = {
    from(table: string) {
      calls.push(['from', table]);
      const answer = { data: null, error: null, ...(results[Math.min(next++, results.length - 1)] ?? {}) };
      const chain: Record<string, unknown> = {};
      for (const op of ['select', 'upsert', 'update', 'eq', 'neq', 'is', 'or']) {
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

  const NEW_ITEM = { id: 'msg-1', userId: 'u1', source: 'email', subject: 'S', from: 'a@b.c', receivedAt: '2026-04-25T00:00:00.000Z' };
  const NOW = () => new Date('2026-12-02T12:00:00.000Z');
  const FRESH = {
    source: 'email', subject: 'S', from_address: 'a@b.c', received_ago: '2026-04-25T00:00:00.000Z', status: 'parsing',
    parsed: null, vendor: null, suggested_trip: null, suggested_confidence: null, note: null,
  };

  it('claims a new row with one insert that ignores a row that is already there', async () => {
    const { client, calls } = fakeClient({ data: [{ id: 'msg-1' }] });
    expect(await supabaseInboxStore(client, NOW).startItem(NEW_ITEM)).toEqual({ ok: true, data: { claimed: true } });
    expect(calls).toEqual([
      ['from', 'inbox_items'],
      ['upsert', { id: 'msg-1', user_id: 'u1', ...FRESH }, { onConflict: 'id,user_id', ignoreDuplicates: true }],
      ['select', 'id'],
    ]);
  });

  it('takes over an existing row in one conditional update: unread, and either left for review or untouched for ten minutes', async () => {
    const { client, calls } = fakeClient({ data: [] }, { data: [{ id: 'msg-1' }] });
    expect(await supabaseInboxStore(client, NOW).startItem(NEW_ITEM)).toEqual({ ok: true, data: { claimed: true } });
    expect(calls.slice(3)).toEqual([
      ['from', 'inbox_items'],
      // created_at is moved to now, so a second caller's identical update no longer matches.
      ['update', { ...FRESH, created_at: '2026-12-02T12:00:00.000Z' }],
      ['eq', 'id', 'msg-1'],
      ['eq', 'user_id', 'u1'],
      ['is', 'parsed', null],
      ['or', 'status.eq.needs_review,created_at.lt.2026-12-02T11:50:00.000Z'],
      ['select', 'id'],
    ]);
  });

  it('does not claim a row that is being read, and says it is not finished', async () => {
    const { client, calls } = fakeClient({ data: [] }, { data: [] }, { data: { parsed: null } });
    expect(await supabaseInboxStore(client, NOW).startItem(NEW_ITEM)).toEqual({ ok: true, data: { claimed: false, finished: false } });
    expect(calls.slice(-4)).toEqual([['from', 'inbox_items'], ['select', 'parsed'], ['eq', 'id', 'msg-1'], ['eq', 'user_id', 'u1']]);
  });

  it('does not claim a row that already holds a reading, and says it is finished', async () => {
    const { client } = fakeClient({ data: [] }, { data: [] }, { data: { parsed: { type: 'flight' } } });
    expect(await supabaseInboxStore(client, NOW).startItem(NEW_ITEM)).toEqual({ ok: true, data: { claimed: false, finished: true } });
  });

  it('treats a row it cannot find after losing the claim as not finished, so the delivery is tried again', async () => {
    const { client } = fakeClient({ data: null }, { data: null }, { data: null });
    expect(await supabaseInboxStore(client, NOW).startItem(NEW_ITEM)).toEqual({ ok: true, data: { claimed: false, finished: false } });
  });

  it('uses the real clock when none is given', async () => {
    const { client, calls } = fakeClient({ data: [] }, { data: [] });
    await supabaseInboxStore(client).startItem(NEW_ITEM);
    const update = calls.find((c) => c[0] === 'update')?.[1] as { created_at: string };
    expect(Math.abs(new Date(update.created_at).getTime() - Date.now())).toBeLessThan(5000);
  });

  it('finishes an item for its owner only', async () => {
    const { client, calls } = fakeClient();
    const update = { status: 'needs_review', note: 'n' } as const;
    expect(await supabaseInboxStore(client).finishItem('u1', 'msg-1', update)).toEqual({ ok: true, data: null });
    expect(calls).toEqual([['from', 'inbox_items'], ['update', update], ['eq', 'id', 'msg-1'], ['eq', 'user_id', 'u1']]);
  });

  it('reports a failed write as a result, without the database’s own message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = (...r: { data?: unknown; error?: unknown }[]) => supabaseInboxStore(fakeClient(...r).client, NOW);
    const broken = { error: { message: 'secret detail' } };
    const results = [
      await store(broken).startItem(NEW_ITEM),
      await store({ data: [] }, broken).startItem(NEW_ITEM),
      await store(broken).finishItem('u', 'i', { status: 'needs_review', note: 'n' }),
    ];
    for (const result of results) {
      expect(result).toEqual({ ok: false, error: { code: 'write_failed', message: expect.not.stringContaining('secret') } });
    }
  });
});
