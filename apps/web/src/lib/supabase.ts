import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO } from './demo';

/* v8 ignore start */
/**
 * The browser's Supabase client. Without `VITE_SUPABASE_URL` and
 * `VITE_SUPABASE_ANON_KEY` it points at a placeholder, so the app still loads
 * (on fixtures) and a build needs no credentials. In a demo build (`VITE_DEMO`)
 * no client is created at all, so nothing can reach Supabase; `db.ts` never
 * touches this value in that build.
 */
export const supabase: SupabaseClient = DEMO
  ? (null as unknown as SupabaseClient)
  : createClient(
      import.meta.env['VITE_SUPABASE_URL'] ?? 'https://placeholder.supabase.co',
      import.meta.env['VITE_SUPABASE_ANON_KEY'] ?? 'placeholder-key',
    );
/* v8 ignore end */
