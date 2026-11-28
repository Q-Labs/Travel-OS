-- Keep helper functions out of the public API.
--
-- Supabase exposes every function in `public` at /rest/v1/rpc/<name>, callable
-- by the `anon` role (not signed in) and `authenticated` (signed in), because
-- Postgres gives EXECUTE to PUBLIC by default. None of these functions is meant
-- to be called by a client:
--
--   rls_auto_enable    event-trigger helper Supabase provisions to switch row
--                      level security on for new tables. SECURITY DEFINER, so
--                      a caller would run it as the table owner. It exists on
--                      the hosted project, not in our migration files, so
--                      this is the only place its grants are recorded.
--   ensure_inbox_token trigger function on auth.users (SECURITY DEFINER).
--   new_inbox_token    token generator, called only by the function above.
--
-- A trigger is allowed to run its function without the signed-in user holding
-- EXECUTE, and the owner keeps it, so revoking does not stop any of them from
-- doing their job. Found by Supabase's security advisor on 28 Nov 2026
-- (lints 0028 and 0029) when #115 read the live project.
--
-- Written as a loop over the names that exist, so it is a no-op where one is
-- missing (a fresh database has no `rls_auto_enable`) and safe to run twice.

do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('rls_auto_enable', 'ensure_inbox_token', 'new_inbox_token')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
