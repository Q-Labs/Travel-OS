import type { SupabaseClient } from '@supabase/supabase-js';
import { fail, ok, type Result } from '../../../apps/web/src/lib/result.ts';
import type { InboxStore } from './inboxIngest.ts';

/** How long an item may sit "parsing" before a redelivery is allowed to take it over. An Edge Function stops at 150 seconds, so ten minutes is a crash, not a slow call. */
const STALE_AFTER_MS = 10 * 60 * 1000;

/** The ingest function's database port, answered by Supabase through the service-role client. */
export function supabaseInboxStore(supabase: SupabaseClient, now: () => Date = () => new Date()): InboxStore {
  /** The database's message can name columns and constraints; it is logged here and not passed on. */
  function failed(what: string, error: { message: string }): Result<never> {
    console.error(`[ingest] ${what} failed`, error.message);
    return fail('write_failed', `${what} failed`);
  }

  return {
    async userIdForToken(token) {
      const { data } = await supabase
        .from('user_inbox_tokens')
        .select('user_id')
        .eq('token', token)
        .maybeSingle();
      return (data as { user_id: string } | null)?.user_id ?? null;
    },
    async activeTrips(userId) {
      const { data } = await supabase
        .from('trips')
        .select('id,destination,country,start_date,end_date,date_approx,stage')
        .eq('user_id', userId)
        .neq('stage', 'archived');
      return data ?? [];
    },
    async startItem(item) {
      const fresh = {
        source: item.source,
        subject: item.subject,
        from_address: item.from,
        received_ago: item.receivedAt,
        status: 'parsing',
        parsed: null,
        vendor: null,
        suggested_trip: null,
        suggested_confidence: null,
        note: null,
      };

      // Claim a new row: one statement, and a row that is already there is left alone.
      const inserted = await supabase
        .from('inbox_items')
        .upsert({ id: item.id, user_id: item.userId, ...fresh }, { onConflict: 'id,user_id', ignoreDuplicates: true })
        .select('id');
      if (inserted.error) return failed('creating the inbox item', inserted.error);
      if (inserted.data && inserted.data.length > 0) return ok({ claimed: true as const });

      // The row exists. Take it over only if nothing has read it and nobody is working on it:
      // its last attempt ended in review, or it has sat "parsing" for longer than a function can
      // run (a crash). One conditional update, so only one of two overlapping deliveries gets a
      // row back; `created_at` moves to now, so the other's identical update no longer matches.
      const at = now();
      const cutoff = new Date(at.getTime() - STALE_AFTER_MS).toISOString();
      const taken = await supabase
        .from('inbox_items')
        .update({ ...fresh, created_at: at.toISOString() })
        .eq('id', item.id)
        .eq('user_id', item.userId)
        .is('parsed', null)
        .or(`status.eq.needs_review,created_at.lt.${cutoff}`)
        .select('id');
      if (taken.error) return failed('claiming the inbox item', taken.error);
      if (taken.data && taken.data.length > 0) return ok({ claimed: true as const });

      // Someone else holds it. Say whether they are done, so the caller can answer "done" or "ask me again".
      const { data: row } = await supabase
        .from('inbox_items')
        .select('parsed')
        .eq('id', item.id)
        .eq('user_id', item.userId)
        .maybeSingle();
      return ok({ claimed: false as const, finished: Boolean((row as { parsed: unknown } | null)?.parsed) });
    },
    async finishItem(userId, id, update) {
      const { error } = await supabase
        .from('inbox_items')
        .update(update)
        .eq('id', id)
        .eq('user_id', userId);
      return error ? failed('saving the inbox item', error) : ok(null);
    },
  };
}
