// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseCalendarStore } from './supabaseCalendarStore.ts';

/** A stand-in for the one query shape the store uses: from → select → eq → (maybeSingle | await). */
function fakeClient(results: Record<string, { data: unknown; error?: unknown }>) {
  const calls: Array<{ table: string; column: string; value: unknown }> = [];
  const client = {
    from(table: string) {
      const result = { error: null, ...results[table] };
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          calls.push({ table, column, value });
          return chain;
        },
        maybeSingle: async () => result,
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
          Promise.resolve(result).then(res, rej),
      };
      return chain;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe('supabaseCalendarStore', () => {
  it('finds the user a token belongs to', async () => {
    const { client, calls } = fakeClient({ user_inbox_tokens: { data: { user_id: 'u1' } } });
    expect(await supabaseCalendarStore(client).userIdForToken('abc')).toBe('u1');
    expect(calls).toEqual([{ table: 'user_inbox_tokens', column: 'token', value: 'abc' }]);
  });

  it('finds nobody for an unknown token', async () => {
    const { client } = fakeClient({ user_inbox_tokens: { data: null } });
    expect(await supabaseCalendarStore(client).userIdForToken('nope')).toBeNull();
  });

  it('lists the rows of one user', async () => {
    const { client, calls } = fakeClient({
      trips: { data: [{ id: 't1' }] },
      trip_details: { data: [{ trip_id: 't1' }] },
    });
    const store = supabaseCalendarStore(client);
    expect(await store.trips('u1')).toEqual([{ id: 't1' }]);
    expect(await store.tripDetails('u1')).toEqual([{ trip_id: 't1' }]);
    expect(calls).toEqual([
      { table: 'trips', column: 'user_id', value: 'u1' },
      { table: 'trip_details', column: 'user_id', value: 'u1' },
    ]);
  });

  it('reports a failed trips read as null, and a failed or empty details read as none', async () => {
    const { client } = fakeClient({
      trips: { data: null, error: { message: 'boom' } },
      trip_details: { data: null, error: { message: 'boom' } },
    });
    const store = supabaseCalendarStore(client);
    expect(await store.trips('u1')).toBeNull();
    expect(await store.tripDetails('u1')).toEqual([]);
  });
});
