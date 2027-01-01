-- Travel OS. Tests supabase/migrations/20270102000000_booking_ids.sql on bookings
-- stored before they had ids (#76). Run by the migrations job in ci.yml, after the
-- migrations have been applied to the throwaway database:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f scripts/ci/booking-ids-migration-test.sql
--
-- Everything happens in one transaction that is rolled back. NEVER run this
-- against a real Supabase project.

\set QUIET on
begin;

insert into auth.users (id) values ('00000000-0000-4000-8000-0000000000a1');
insert into public.trips (id, user_id, destination, stage)
select id, '00000000-0000-4000-8000-0000000000a1', 'Lisbon', 'planning'
from unnest(array['tr-old', 'tr-odd', 'tr-none', 'tr-not-a-list']) id;

-- Stored the way the database was before this migration: with nothing watching.
drop trigger if exists trip_details_booking_ids on public.trip_details;
insert into public.trip_details (trip_id, user_id, bookings, packing) values
  ('tr-old', '00000000-0000-4000-8000-0000000000a1',
   '[{"category":"flight","title":"EWR to LIS","status":"done","cost":1420.50,"notes":null},{"category":"flight","title":"EWR to LIS","status":"done","cost":1420.50,"notes":null}]',
   '[{"category":"clothing","item":"Boots","qty":1,"packed":true}]'),
  ('tr-odd', '00000000-0000-4000-8000-0000000000a1', '[7,{"id":"kept","title":"A"},{"id":"","title":"B"},{"id":5,"title":"C"},null]', '[]'),
  ('tr-none', '00000000-0000-4000-8000-0000000000a1', '[]', '[]'),
  ('tr-not-a-list', '00000000-0000-4000-8000-0000000000a1', '{"title":"A"}', '[]');
create temporary table before on commit drop as select * from public.trip_details;

\ir ../../supabase/migrations/20270102000000_booking_ids.sql
create temporary table after_first on commit drop as select * from public.trip_details;
\ir ../../supabase/migrations/20270102000000_booking_ids.sql

do $$
declare
  old_app jsonb;
  kept    text;
begin
  assert not exists (select * from public.trip_details except select * from after_first), 'the second run changed an id';

  -- Every booking has its own id, in the same order, and nothing else about it changed.
  assert (select count(distinct b ->> 'id') = 2 and bool_and(jsonb_typeof(b -> 'id') = 'string')
          from public.trip_details, jsonb_array_elements(bookings) b where trip_id = 'tr-old'), 'two alike bookings get two ids';
  assert (select (select jsonb_agg(b - 'id' order by n) from jsonb_array_elements(a.bookings) with ordinality x (b, n)) = o.bookings
            and a.packing = o.packing
          from public.trip_details a join before o using (trip_id, user_id) where a.trip_id = 'tr-old'), 'only the id was added';

  -- An id already there is kept; one that is empty or not text is replaced; what is not a booking is left alone.
  assert (select bookings -> 0 = '7' and bookings -> 1 = '{"id":"kept","title":"A"}' and bookings -> 4 = 'null'
            and length(bookings -> 2 ->> 'id') > 30 and length(bookings -> 3 ->> 'id') > 30
          from public.trip_details where trip_id = 'tr-odd'), 'odd entries';
  assert (select bookings = '[]' from public.trip_details where trip_id = 'tr-none'), 'an empty list stays empty';
  assert (select bookings = '{"title":"A"}' from public.trip_details where trip_id = 'tr-not-a-list'), 'what is not a list is left alone';

  -- A tab still open on the old app sends bookings without ids. They get ids again, so the trip stays readable.
  select jsonb_agg(b - 'id') into old_app from public.trip_details, jsonb_array_elements(bookings) b where trip_id = 'tr-old';
  insert into public.trip_details (trip_id, user_id, bookings) values ('tr-old', '00000000-0000-4000-8000-0000000000a1', old_app)
  on conflict (trip_id, user_id) do update set bookings = excluded.bookings;
  assert (select bool_and(length(b ->> 'id') > 30) from public.trip_details, jsonb_array_elements(bookings) b where trip_id = 'tr-old'), 'a write without ids gets them';

  -- Saving another document leaves the ids alone, and saving the bookings keeps the ids they came with.
  select bookings #>> '{0,id}' into kept from public.trip_details where trip_id = 'tr-old';
  update public.trip_details set packing = '[]' where trip_id = 'tr-old';
  update public.trip_details set bookings = jsonb_set(bookings, '{0,status}', '"todo"') where trip_id = 'tr-old';
  assert (select bookings #>> '{0,id}' = kept from public.trip_details where trip_id = 'tr-old'), 'a save changed an id';
end $$;

rollback;
\echo 'ok: every stored booking has an id, once, and nothing else changed'
