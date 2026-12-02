import type { SupabaseClient } from '@supabase/supabase-js';
import { fail, ok, type Result } from '../../../apps/web/src/lib/result.ts';
import type { InboxStore } from './inboxIngest.ts';

/** The ingest function's database port, answered by Supabase through the service-role client. */
export function supabaseInboxStore(supabase: SupabaseClient): InboxStore {
  /** The database's message can name columns and constraints; it is logged here and not passed on. */
  function failed(what: string, error: { message: string }): Result<null> {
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
      // An upsert, not an insert: the same email delivered again lands on the same row.
      const { error } = await supabase.from('inbox_items').upsert(
        {
          id: item.id,
          user_id: item.userId,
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
        },
        { onConflict: 'id,user_id' },
      );
      return error ? failed('creating the inbox item', error) : ok(null);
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
