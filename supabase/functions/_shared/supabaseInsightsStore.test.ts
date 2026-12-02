// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseInsightsStore } from './supabaseInsightsStore.ts';

/** Records the chain of calls and answers every terminal with `result`. */
function fakeClient(result: { data?: unknown; error?: unknown } = {}) {
  const calls: unknown[][] = [];
  const answer = { data: null, error: null, ...result };
  const client = {
    from(table: string) {
      calls.push(['from', table]);
      const chain: Record<string, unknown> = {};
      for (const op of ['select', 'upsert', 'delete', 'eq', 'not']) {
        chain[op] = (...args: unknown[]) => { calls.push([op, ...args]); return op === 'upsert' ? Promise.resolve(answer) : chain; };
      }
      chain['then'] = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(answer).then(res, rej);
      return chain;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const INSIGHT = { id: 'wx-1', type: 'weather', severity: 'info', title: 't', body: 'b', trip_id: 'tr-1', created_at: 'now' } as never;

describe('supabaseInsightsStore', () => {
  it('lists each user with trips once', async () => {
    const { client } = fakeClient({ data: [{ user_id: 'u1' }, { user_id: 'u1' }, { user_id: 'u2' }] });
    expect(await supabaseInsightsStore(client).userIds()).toEqual(['u1', 'u2']);
  });

  it('says so when the users cannot be listed', async () => {
    expect(await supabaseInsightsStore(fakeClient({ data: null, error: { message: 'x' } }).client).userIds()).toBeNull();
    expect(await supabaseInsightsStore(fakeClient({ data: null }).client).userIds()).toBeNull();
  });

  it('reads one user’s trips and details, and throws when a read fails', async () => {
    const ok = supabaseInsightsStore(fakeClient({ data: [{ id: 'x' }] }).client);
    expect(await ok.trips('u1')).toEqual([{ id: 'x' }]);
    expect(await ok.tripDetails('u1')).toEqual([{ id: 'x' }]);
    const broken = supabaseInsightsStore(fakeClient({ data: null, error: { message: 'x' } }).client);
    await expect(broken.trips('u1')).rejects.toThrow('Failed to load trips');
    await expect(broken.tripDetails('u1')).rejects.toThrow('Failed to load trip details');
    // A details read that returns nothing and no error is no details.
    expect(await supabaseInsightsStore(fakeClient({ data: null }).client).tripDetails('u1')).toEqual([]);
    await expect(supabaseInsightsStore(fakeClient({ data: null }).client).trips('u1')).rejects.toThrow('Failed to load trips');
  });

  it('upserts generated insights for the user without touching dismissed_at, so a dismissal survives', async () => {
    const { client, calls } = fakeClient();
    await supabaseInsightsStore(client).saveInsights('u1', [INSIGHT]);
    const upsert = calls.find((c) => c[0] === 'upsert')!;
    const [rows, options] = [upsert[1] as Record<string, unknown>[], upsert[2]];
    expect(rows).toEqual([expect.objectContaining({ id: 'wx-1', user_id: 'u1', generated: true })]);
    expect(Object.keys(rows[0]!)).not.toContain('dismissed_at');
    expect(options).toEqual({ onConflict: 'id,user_id' });
  });

  it('throws when the upsert fails', async () => {
    await expect(supabaseInsightsStore(fakeClient({ error: { message: 'x' } }).client).saveInsights('u1', [INSIGHT])).rejects.toThrow('Failed to persist insights');
  });

  it('prunes only this user’s generated insights that are not on the keep list', async () => {
    const { client, calls } = fakeClient();
    await supabaseInsightsStore(client).pruneGenerated('u1', ['a', 'b']);
    expect(calls).toEqual([['from', 'insights'], ['delete'], ['eq', 'user_id', 'u1'], ['eq', 'generated', true], ['not', 'id', 'in', '(a,b)']]);
  });

  it('prunes every generated insight when none is kept, and throws when that fails', async () => {
    const { client, calls } = fakeClient();
    await supabaseInsightsStore(client).pruneGenerated('u1', []);
    expect(calls.some((c) => c[0] === 'not')).toBe(false);
    await expect(supabaseInsightsStore(fakeClient({ error: { message: 'x' } }).client).pruneGenerated('u1', [])).rejects.toThrow('Failed to prune insights');
  });
});
