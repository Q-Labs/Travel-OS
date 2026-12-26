-- The expense ledger (#93, decisions 0004 and 0009): one row per expense, with its
-- split inside the row, and one row per recorded payment between travelers.
--
-- Money is `numeric`. Each expense keeps its original amount and currency, the
-- amount in the trip's own currency, and the rate and the rate's date, so a
-- balance never changes because today's rate did. All three are null while an
-- expense has no rate: it is not converted with a guess.
--
-- The second half turns what people had typed before (`trip_details.splits` and
-- `trips.budget_spent`) into opening entries. Those columns stay in place and are
-- no longer written. Safe to run twice: the ids are made from the account, trip
-- and traveler, so a second run finds every entry already there.

create table if not exists public.expenses (
  id            uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  trip_id       text not null,
  -- 'opening' entries carry over what was typed before expenses were tracked.
  kind          text not null default 'expense' check (kind in ('expense', 'opening')),
  description   text not null,
  amount        numeric not null check (amount > 0),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  spent_on      date not null,
  category      text not null,
  -- No foreign key to travelers: the account holder may have no saved row (#135).
  payer_id      text,
  -- {"type":"equal","among":[id]} | {"type":"shares"|"exact","parts":{id: number}}
  split         jsonb,
  home_amount   numeric check (home_amount is null or home_amount >= 0),
  home_currency text not null check (home_currency ~ '^[A-Z]{3}$'),
  -- Units of the home currency that one unit of `currency` bought on `rate_date`.
  rate          numeric check (rate is null or rate > 0),
  rate_date     date,
  from_booking  boolean not null default false,
  created_at    timestamptz not null default now(),
  primary key (id, user_id),
  foreign key (trip_id, user_id) references public.trips (id, user_id) on delete cascade,
  -- Only an opening entry may have no payer, and then it has no split either: it
  -- counts toward spent and stays out of balances.
  constraint expenses_payer_and_split check (
    (payer_id is null) = (split is null)
    and (kind = 'opening' or payer_id is not null)
    and (split is null or jsonb_typeof(split) = 'object')
  ),
  -- A conversion is kept whole or not at all.
  constraint expenses_conversion check (
    case when currency = home_currency
      then home_amount is not null and home_amount = amount and rate is null and rate_date is null
      else (home_amount is null) = (rate is null) and (rate is null) = (rate_date is null)
    end
  )
);

create table if not exists public.settlements (
  id            uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  trip_id       text not null,
  from_traveler text not null,
  to_traveler   text not null,
  amount        numeric not null check (amount > 0),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  paid_on       date not null,
  created_at    timestamptz not null default now(),
  primary key (id, user_id),
  foreign key (trip_id, user_id) references public.trips (id, user_id) on delete cascade,
  constraint settlements_two_people check (from_traveler <> to_traveler)
);

create index if not exists expenses_trip_idx on public.expenses (trip_id, user_id);
create index if not exists expenses_user_idx on public.expenses (user_id, created_at, id);
create index if not exists settlements_trip_idx on public.settlements (trip_id, user_id);
create index if not exists settlements_user_idx on public.settlements (user_id, created_at, id);

-- ── Who can reach them ───────────────────────────────────────────────────────
-- The signed-in owner of a row, and nobody else. The grants are written out so
-- the tables do not depend on what a project gives new tables by default.

alter table public.expenses    enable row level security;
alter table public.settlements enable row level security;

drop policy if exists expenses_owner on public.expenses;
create policy expenses_owner on public.expenses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists settlements_owner on public.settlements;
create policy settlements_owner on public.settlements for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.expenses, public.settlements from anon, authenticated;
grant select, insert, update, delete on public.expenses, public.settlements to authenticated;

-- ── Opening entries ──────────────────────────────────────────────────────────
-- `splits` held one total paid and one total share per traveler. Each traveler
-- who paid becomes one entry, split by exact amounts. To keep every balance as it
-- was, the payments and the shares are laid end to end on one line, in cents and
-- in traveler order: the part of a payer's stretch that lies over a traveler's
-- stretch is what that traveler owes of that payment.
--
-- Where the old numbers did not agree with each other there is no balance to keep:
-- money paid beyond all the shares counts as the payer's own, and a share nobody
-- paid for is dropped. An entry in `splits` that is not a traveler and two numbers
-- is skipped.

with old as (
  select t.user_id, t.id as trip_id, t.budget_currency as currency, t.created_at::date as spent_on,
         s.item ->> 'travelerId' as traveler,
         case when t.budget_currency = 'JPY' then 1 else 100 end as units,
         sum(greatest((s.item ->> 'paid')::numeric, 0))  as paid,
         sum(greatest((s.item ->> 'share')::numeric, 0)) as share
  from public.trips t
  join public.trip_details d on d.trip_id = t.id and d.user_id = t.user_id
  -- The subquery keeps the casts above from ever seeing an entry of the wrong shape.
  cross join lateral (
    select case when jsonb_typeof(e -> 'paid') = 'number' and jsonb_typeof(e -> 'share') = 'number'
                 and jsonb_typeof(e -> 'travelerId') = 'string' then e end as item
    from jsonb_array_elements(case when jsonb_typeof(d.splits) = 'array' then d.splits else '[]'::jsonb end) e
  ) s
  where s.item is not null and t.budget_currency ~ '^[A-Z]{3}$'
  group by 1, 2, 3, 4, 5, 6
),
line as (
  select *,
         round(paid * units)  as paid_units,
         sum(round(paid * units))  over w as paid_end,
         sum(round(share * units)) over w as share_end,
         round(share * units) as share_units
  from old
  window w as (partition by user_id, trip_id order by traveler rows unbounded preceding)
),
parts as (
  select p.user_id, p.trip_id, p.traveler as payer, s.traveler,
         least(p.paid_end, s.share_end) - greatest(p.paid_end - p.paid_units, s.share_end - s.share_units) as part
  from line p
  join line s using (user_id, trip_id)
  where p.paid_units > 0
),
owed as (
  select user_id, trip_id, payer, traveler, part from parts where part > 0
  union all
  -- What was paid beyond all the shares is the payer's own.
  select p.user_id, p.trip_id, p.traveler, p.traveler,
         p.paid_units - coalesce((
           select sum(part) from parts x
           where x.part > 0 and x.user_id = p.user_id and x.trip_id = p.trip_id and x.payer = p.traveler
         ), 0)
  from line p
  where p.paid_units > 0
),
per_traveler as (
  select user_id, trip_id, payer, traveler, sum(part) as part
  from owed group by 1, 2, 3, 4 having sum(part) > 0
)
insert into public.expenses
  (id, user_id, trip_id, kind, description, amount, currency, spent_on, category, payer_id, split, home_amount, home_currency)
select md5(concat_ws('|', 'opening', l.user_id, l.trip_id, l.traveler))::uuid,
       l.user_id, l.trip_id, 'opening', 'Paid before expenses were tracked',
       round(l.paid_units / l.units, 2), l.currency, l.spent_on, 'Other', l.traveler,
       jsonb_build_object('type', 'exact', 'parts', jsonb_object_agg(o.traveler, round(o.part / l.units, 2))),
       round(l.paid_units / l.units, 2), l.currency
from line l
join per_traveler o on o.user_id = l.user_id and o.trip_id = l.trip_id and o.payer = l.traveler
group by l.user_id, l.trip_id, l.traveler, l.paid_units, l.units, l.currency, l.spent_on
on conflict (id, user_id) do nothing;

-- A typed "spent" total that the entries above do not reach: with no splits that is
-- all of it. Nobody is on file as paying it, so it has no payer and no split.
with typed as (
  select t.user_id, t.id as trip_id, t.budget_currency as currency, t.created_at::date as spent_on,
         round(t.budget_spent, case when t.budget_currency = 'JPY' then 0 else 2 end)
           - coalesce((
               select sum(e.amount) from public.expenses e
               where e.user_id = t.user_id and e.trip_id = t.id and e.kind = 'opening' and e.payer_id is not null
             ), 0) as rest
  from public.trips t
  where t.budget_currency ~ '^[A-Z]{3}$'
)
insert into public.expenses
  (id, user_id, trip_id, kind, description, amount, currency, spent_on, category, home_amount, home_currency)
select md5(concat_ws('|', 'opening-total', user_id, trip_id))::uuid,
       user_id, trip_id, 'opening', 'Spent before expenses were tracked', rest, currency, spent_on, 'Other', rest, currency
from typed
where rest > 0
on conflict (id, user_id) do nothing;
