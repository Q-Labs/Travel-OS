// Not covered by Vitest: this file runs only on Deno, and holds nothing but the wiring.
// The handler it serves is in `_shared/insightsRefresh.ts`, which is.
import { createClient } from '@supabase/supabase-js';
import { createInsightsHandler } from '../_shared/insightsRefresh.ts';
import { supabaseInsightsStore } from '../_shared/supabaseInsightsStore.ts';
import { supabaseSecretKey } from '../_shared/supabaseSecretKey.ts';

Deno.serve(
  createInsightsHandler({
    // The platform provides both values to every Edge Function.
    store: supabaseInsightsStore(
      createClient(Deno.env.get('SUPABASE_URL') ?? '', supabaseSecretKey((name) => Deno.env.get(name))),
    ),
    fetchFn: (url) => fetch(url),
    now: () => new Date(),
    // An unset secret matches nothing, so a function deployed without one refuses every caller.
    secret: Deno.env.get('INSIGHTS_REFRESH_SECRET') ?? '',
  }),
);
