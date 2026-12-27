-- Travel OS. Tests supabase/migrations/20261226000000_expenses_and_settlements.sql
-- on trips that already have money typed into them (#93). Run by the migrations
-- job in ci.yml, after the migrations have been applied to the throwaway database:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f scripts/ci/expenses-migration-test.sql
--
-- It seeds two accounts, runs the migration file twice over them, and checks what
-- came out. Everything happens in one transaction that is rolled back, so nothing
-- is left behind. NEVER run this against a real Supabase project.

\set QUIET on
begin;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000b2');

insert into public.trips (id, user_id, destination, stage, budget_spent, budget_currency, travelers, created_at) values
  ('tr-splits',  '00000000-0000-4000-8000-0000000000a1', 'Lisbon',  'planning', 1420,   'USD', '{t1,t2}',       '2026-05-04T12:00:00Z'),
  ('tr-four',    '00000000-0000-4000-8000-0000000000a1', 'Iceland', 'booked',   7840,   'USD', '{t1,t2,t3,t4}', '2026-05-04T12:00:00Z'),
  ('tr-cents',   '00000000-0000-4000-8000-0000000000a1', 'Porto',   'planning', 100,    'USD', '{t1,t2,t3}',    '2026-05-04T12:00:00Z'),
  ('tr-more',    '00000000-0000-4000-8000-0000000000a1', 'Rome',    'planning', 500,    'EUR', '{t1,t2}',       '2026-05-04T12:00:00Z'),
  ('tr-yen',     '00000000-0000-4000-8000-0000000000a1', 'Kyoto',   'planning', 30001,  'JPY', '{t1,t2}',       '2026-05-04T12:00:00Z'),
  ('tr-typed',   '00000000-0000-4000-8000-0000000000a1', 'Berlin',  'booked',   640.50, 'USD', '{t1}',          '2026-05-04T12:00:00Z'),
  ('tr-nothing', '00000000-0000-4000-8000-0000000000a1', 'Oslo',    'dreaming', 0,      'USD', '{t1}',          '2026-05-04T12:00:00Z'),
  ('tr-broken',  '00000000-0000-4000-8000-0000000000a1', 'Paris',   'planning', 0,      'USD', '{t1}',          '2026-05-04T12:00:00Z'),
  -- The same trip and traveler ids on another account: ids must not collide.
  ('tr-splits',  '00000000-0000-4000-8000-0000000000b2', 'Lisbon',  'planning', 50,     'USD', '{t1,t2}',       '2026-05-04T12:00:00Z');

insert into public.trip_details (trip_id, user_id, splits) values
  ('tr-splits', '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":1200,"share":710},{"travelerId":"t2","paid":220,"share":710}]'),
  ('tr-four',   '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":4800,"share":1960},{"travelerId":"t2","paid":2100,"share":1960},{"travelerId":"t3","paid":640,"share":1960},{"travelerId":"t4","paid":300,"share":1960}]'),
  ('tr-cents',  '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":100,"share":33.34},{"travelerId":"t2","paid":0,"share":33.33},{"travelerId":"t3","paid":0,"share":33.33}]'),
  ('tr-more',   '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":300,"share":150},{"travelerId":"t2","paid":0,"share":150}]'),
  ('tr-yen',    '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":30001,"share":15001},{"travelerId":"t2","paid":0,"share":15000}]'),
  ('tr-broken', '00000000-0000-4000-8000-0000000000a1', '[{"travelerId":"t1","paid":"lots","share":1},7,{"paid":5,"share":5}]'),
  ('tr-splits', '00000000-0000-4000-8000-0000000000b2', '[{"travelerId":"t1","paid":50,"share":25},{"travelerId":"t2","paid":0,"share":25}]');

\ir ../../supabase/migrations/20261226000000_expenses_and_settlements.sql
create temporary table after_first on commit drop as select * from public.expenses;
\ir ../../supabase/migrations/20261226000000_expenses_and_settlements.sql

do $$
declare
  wrong text;
  n     integer;
begin
  -- The second run changed nothing.
  select count(*) into n from (
    (select * from public.expenses except select * from after_first)
    union all
    (select * from after_first except select * from public.expenses)
  ) d;
  assert n = 0, format('the second run changed %s rows', n);

  -- Every traveler paid, owes and nets exactly what the old splits said.
  with old as (
    select d.user_id, d.trip_id, s ->> 'travelerId' as traveler, (s ->> 'paid')::numeric as paid, (s ->> 'share')::numeric as share
    from public.trip_details d, jsonb_array_elements(d.splits) s
    where d.trip_id <> 'tr-broken'
  ),
  paid as (
    select user_id, trip_id, payer_id as traveler, sum(amount) as paid
    from public.expenses where payer_id is not null group by 1, 2, 3
  ),
  shares as (
    select e.user_id, e.trip_id, p.key as traveler, sum(p.value::numeric) as share
    from public.expenses e, jsonb_each_text(e.split -> 'parts') p group by 1, 2, 3
  )
  select string_agg(format('%s/%s', o.trip_id, o.traveler), ', ') into wrong
  from old o
  left join paid   using (user_id, trip_id, traveler)
  left join shares using (user_id, trip_id, traveler)
  where o.paid <> coalesce(paid.paid, 0) or o.share <> coalesce(shares.share, 0);
  assert wrong is null, format('these balances changed: %s', wrong);

  -- Every split adds up to its own expense, and every entry is an opening one in the trip's currency.
  select string_agg(e.trip_id, ', ') into wrong
  from public.expenses e
  where e.split is not null
    and e.amount <> (select sum(p.value::numeric) from jsonb_each_text(e.split -> 'parts') p);
  assert wrong is null, format('these splits do not add up: %s', wrong);
  select count(*) into n from public.expenses e join public.trips t on t.id = e.trip_id and t.user_id = e.user_id
  where e.kind <> 'opening' or e.currency <> t.budget_currency or e.home_currency <> t.budget_currency
     or e.home_amount <> e.amount or e.spent_on <> date '2026-05-04';
  assert n = 0, format('%s opening entries have the wrong kind, currency, home amount or date', n);

  -- "Spent" is what it was, trip by trip.
  select string_agg(t.id, ', ') into wrong
  from public.trips t
  where t.budget_spent <> coalesce((select sum(amount) from public.expenses e where e.trip_id = t.id and e.user_id = t.user_id), 0);
  assert wrong is null, format('spent changed on: %s', wrong);

  -- A typed total with no splits, and the part of one that nobody is down as paying, has no payer and no split.
  assert (select count(*) from public.expenses where trip_id = 'tr-typed') = 1, 'a typed total makes one entry';
  assert (select payer_id is null and split is null and amount = 640.50 from public.expenses where trip_id = 'tr-typed'), 'a typed total has no payer';
  assert (select amount from public.expenses where trip_id = 'tr-more' and payer_id is null) = 200, 'the rest of a typed total is kept';
  assert (select count(*) from public.expenses where trip_id in ('tr-nothing', 'tr-broken')) = 0, 'nothing is made up';
end $$;

-- A second account cannot read, change or add to the first one's ledger.
insert into public.settlements (id, user_id, trip_id, from_traveler, to_traveler, amount, currency, paid_on)
values ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-0000000000a1', 'tr-splits', 't2', 't1', 100, 'USD', '2026-05-05');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000b2';
do $$
declare
  n integer;
begin
  assert (select count(*) from public.expenses where user_id <> auth.uid()) = 0, 'expenses leak between accounts';
  assert (select count(*) from public.expenses) = 1, 'an account can read its own expenses';
  assert (select count(*) from public.settlements) = 0, 'settlements leak between accounts';
  update public.expenses set amount = 1 where user_id <> auth.uid();
  get diagnostics n = row_count;
  assert n = 0, 'an account changed another one''s expense';
  begin
    insert into public.settlements (id, user_id, trip_id, from_traveler, to_traveler, amount, currency, paid_on)
    values (gen_random_uuid(), '00000000-0000-4000-8000-0000000000a1', 'tr-splits', 't2', 't1', 1, 'USD', '2026-05-05');
    raise exception 'an account wrote into another one''s settlements';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- The checks refuse what the app must never store.
do $$
declare
  bad text;
begin
  foreach bad in array array[
    $q$update public.expenses set amount = 0 where trip_id = 'tr-typed'$q$,
    $q$update public.expenses set currency = 'usd' where trip_id = 'tr-typed'$q$,
    $q$update public.expenses set kind = 'gift' where trip_id = 'tr-typed'$q$,
    $q$update public.expenses set kind = 'expense' where trip_id = 'tr-typed'$q$,
    $q$update public.expenses set payer_id = 't1' where trip_id = 'tr-typed'$q$,
    $q$update public.expenses set home_amount = null, currency = 'EUR', rate = 1.1 where trip_id = 'tr-typed'$q$,
    $q$update public.settlements set to_traveler = from_traveler$q$,
    $q$update public.settlements set amount = -1$q$
  ] loop
    begin
      execute bad;
      raise exception 'this should have been refused: %', bad using errcode = 'P0002';
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- Deleting a trip takes its ledger with it.
delete from public.trips where id = 'tr-splits' and user_id = '00000000-0000-4000-8000-0000000000a1';
do $$ begin
  assert (select count(*) from public.expenses where trip_id = 'tr-splits' and user_id = '00000000-0000-4000-8000-0000000000a1') = 0, 'expenses outlive their trip';
  assert (select count(*) from public.settlements) = 0, 'settlements outlive their trip';
end $$;

rollback;
\echo 'ok: old splits and typed totals carry over, twice, and no account sees another''s ledger'
