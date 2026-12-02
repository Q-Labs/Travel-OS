import type { SupabaseClient } from '@supabase/supabase-js';
import type { CalendarStore } from './calendarFeed.ts';

/** The feed's database port, answered by Supabase through the service-role client. */
export function supabaseCalendarStore(supabase: SupabaseClient): CalendarStore {
  return {
    async userIdForToken(token) {
      const { data } = await supabase
        .from('user_inbox_tokens')
        .select('user_id')
        .eq('token', token)
        .maybeSingle();
      return (data as { user_id: string } | null)?.user_id ?? null;
    },
    async trips(userId) {
      const { data, error } = await supabase.from('trips').select('*').eq('user_id', userId);
      return error || !data ? null : data;
    },
    async tripDetails(userId) {
      const { data } = await supabase.from('trip_details').select('*').eq('user_id', userId);
      return data ?? [];
    },
  };
}
