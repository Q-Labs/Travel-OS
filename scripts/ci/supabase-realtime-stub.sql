-- Travel OS. Run after supabase-roles.sql and supabase-auth-stub.sql, before the
-- migrations, by the migrations job in ci.yml.
--
-- Stand-in for the Realtime publication every Supabase project ships with.
-- 20260824000000_initial_schema.sql adds `inbox_items` to `supabase_realtime`
-- so the inbox updates live; a plain Postgres has no such publication, so
-- without this the migration would fail in CI while working on Supabase.
--
-- NEVER run this against a real Supabase project: there the publication
-- already exists and is owned by Supabase. Safe to run repeatedly.
-- (Postgres warns that wal_level is not "logical"; the publication is still
-- created, which is all the migration needs.)

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END
$$;
