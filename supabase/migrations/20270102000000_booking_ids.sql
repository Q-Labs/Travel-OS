-- Every stored booking gets an `id` (#76, decision 0004), so the app can name a
-- booking by something that stays the same when the list around it changes.
--
-- The ids are made here, once, and never in the browser for a booking that is
-- already stored: two devices would each invent a different one.
--
-- A trigger does it rather than a single update, because a tab still open on the
-- previous release reads bookings without their new id and writes them back that
-- way. An id that is there is kept, so running this again changes nothing. An
-- entry that is not an object is left as it is, for the app to report.

create or replace function public.give_bookings_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.bookings) = 'array' then
    select coalesce(jsonb_agg(
      case when jsonb_typeof(b) = 'object' and (jsonb_typeof(b -> 'id') is distinct from 'string' or b ->> 'id' = '')
        then b || jsonb_build_object('id', 'bk-' || gen_random_uuid())
        else b
      end order by n), '[]')
    into new.bookings
    from jsonb_array_elements(new.bookings) with ordinality as x (b, n);
  end if;
  return new;
end $$;

-- A trigger runs its function without the caller holding EXECUTE, and nothing else should call it.
revoke execute on function public.give_bookings_ids() from public, anon, authenticated;

drop trigger if exists trip_details_booking_ids on public.trip_details;
create trigger trip_details_booking_ids
  before insert or update of bookings on public.trip_details
  for each row execute function public.give_bookings_ids();

-- The bookings already stored: writing each list back to itself runs the trigger.
update public.trip_details set bookings = bookings;
