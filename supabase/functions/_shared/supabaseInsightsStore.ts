import type { SupabaseClient } from '@supabase/supabase-js';
import type { Insight } from '../../../apps/web/src/lib/types.ts';
import type { InsightsStore } from './insightsRefresh.ts';

/** The refresh's database port, answered by Supabase through the service-role client. */
export function supabaseInsightsStore(supabase: SupabaseClient): InsightsStore {
  return {
    async userIds() {
      const { data, error } = await supabase.from('trips').select('user_id');
      if (error || !data) return null;
      return [...new Set((data as { user_id: string }[]).map((row) => row.user_id))];
    },
    async trips(userId) {
      const { data, error } = await supabase.from('trips').select('*').eq('user_id', userId);
      if (error || !data) throw new Error('Failed to load trips');
      return data;
    },
    async tripDetails(userId) {
      const { data, error } = await supabase.from('trip_details').select('*').eq('user_id', userId);
      if (error) throw new Error('Failed to load trip details');
      return data ?? [];
    },
    async saveInsights(userId, insights) {
      // `dismissed_at` is deliberately absent from the payload: on conflict only
      // the listed columns are updated, so a dismissal survives the nightly
      // rewrite instead of being resurrected.
      const { error } = await supabase
        .from('insights')
        .upsert(
          insights.map((insight: Insight) => ({ ...insight, user_id: userId, generated: true })),
          { onConflict: 'id,user_id' },
        );
      if (error) throw new Error('Failed to persist insights');
    },
    async pruneGenerated(userId, keepIds) {
      let stale = supabase.from('insights').delete().eq('user_id', userId).eq('generated', true);
      if (keepIds.length > 0) stale = stale.not('id', 'in', `(${keepIds.join(',')})`);
      const { error } = await stale;
      if (error) throw new Error('Failed to prune insights');
    },
  };
}
