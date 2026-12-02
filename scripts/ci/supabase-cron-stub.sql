-- Travel OS. Run after the other stubs in scripts/ci, before the migrations, by the
-- migrations job in ci.yml.
--
-- Stand-ins for the three things a Supabase project has and a plain Postgres does
-- not, which 20261202000000_schedule_insights_refresh.sql uses:
--
--   cron.schedule(name, schedule, command)   pg_cron. A job with a name that already
--                                            exists is replaced, as in pg_cron 1.3+,
--                                            so the job count can be checked.
--   net.http_post(...)                       pg_net. Only has to exist: the job's
--                                            command is stored, never run here.
--   vault.decrypted_secrets                  Supabase Vault's view of its secrets.
--
-- NEVER run this against a real Supabase project: it would create schemas that
-- pg_cron, pg_net and Vault own there. Safe to run repeatedly.

CREATE SCHEMA IF NOT EXISTS cron;
CREATE TABLE IF NOT EXISTS cron.job (
  jobid    bigserial PRIMARY KEY,
  jobname  text UNIQUE,
  schedule text NOT NULL,
  command  text NOT NULL
);
CREATE OR REPLACE FUNCTION cron.schedule(job_name text, schedule text, command text)
RETURNS bigint LANGUAGE sql AS $$
  INSERT INTO cron.job (jobname, schedule, command) VALUES (job_name, schedule, command)
  ON CONFLICT (jobname) DO UPDATE SET schedule = EXCLUDED.schedule, command = EXCLUDED.command
  RETURNING jobid;
$$;

CREATE SCHEMA IF NOT EXISTS net;
CREATE OR REPLACE FUNCTION net.http_post(
  url text, body jsonb DEFAULT '{}'::jsonb, params jsonb DEFAULT '{}'::jsonb,
  headers jsonb DEFAULT '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds integer DEFAULT 5000
) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;

CREATE SCHEMA IF NOT EXISTS vault;
CREATE TABLE IF NOT EXISTS vault.secrets (name text PRIMARY KEY, secret text NOT NULL);
CREATE OR REPLACE VIEW vault.decrypted_secrets AS
  SELECT name, secret AS decrypted_secret FROM vault.secrets;
