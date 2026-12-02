-- Schedule the daily insights refresh with Supabase Cron (#122).
--
-- At 06:00 UTC every day, pg_cron asks pg_net to POST to the `insights-refresh`
-- Edge Function, with a secret header the function checks before it does anything
-- (handler: supabase/functions/_shared/insightsRefresh.ts). It replaces the Vercel
-- Cron entry, which has never run in production.
--
-- The address and the secret are NOT in this file. They are read from Supabase
-- Vault each time the job runs, so a migration in a public repository holds no
-- credential and rotating the secret is not a migration. Once per project, as the
-- owner, in the SQL editor:
--
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<the same value as the function secret INSIGHTS_REFRESH_SECRET>',
--                              'insights_refresh_secret');
--
-- Until both exist the job runs and fails: `cron.job_run_details` says so, and the
-- insights simply do not refresh.
--
-- Safe to run twice: `cron.schedule` with a name that already exists replaces that
-- job, so there is one schedule however many times this runs.
--
-- A plain Postgres (the CI migrations job) has none of pg_cron, pg_net or Vault;
-- scripts/ci/supabase-cron-stub.sql stands in for them there, and the extensions
-- are created only where they are available.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

select cron.schedule(
  'insights-refresh',
  '0 6 * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/insights-refresh',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'insights_refresh_secret')
    ),
    body := '{}'::jsonb,
    -- How long pg_net waits for the answer. The function keeps going if the wait ends.
    timeout_milliseconds := 60000
  );
  $job$
);
