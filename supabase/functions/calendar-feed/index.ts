// Not covered by Vitest: this file runs only on Deno, and holds nothing but the wiring.
// The handler it serves is in `_shared/calendarFeed.ts`, which is.
import { createClient } from '@supabase/supabase-js';
import { createCalendarHandler } from '../_shared/calendarFeed.ts';
import { supabaseCalendarStore } from '../_shared/supabaseCalendarStore.ts';
import { supabaseSecretKey } from '../_shared/supabaseSecretKey.ts';

Deno.serve(
  createCalendarHandler({
    // The platform provides both values to every Edge Function.
    store: supabaseCalendarStore(
      createClient(Deno.env.get('SUPABASE_URL') ?? '', supabaseSecretKey((name) => Deno.env.get(name))),
    ),
    now: () => new Date(),
  }),
);
