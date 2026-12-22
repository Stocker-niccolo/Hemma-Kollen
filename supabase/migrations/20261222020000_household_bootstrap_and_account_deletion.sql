-- 1) Skapa första hushållet säkert.
-- En insert med RETURNING nekas av "households_read_members" eftersom ägaren
-- blir medlem först i en AFTER-trigger. Funktionen hämtar eller skapar i ett
-- steg, och låset gör att två samtidiga anrop inte ger två hushåll.
create or replace function public.get_or_create_household()
returns public.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  result public.households;
begin
  if me is null then
    raise exception 'not authenticated';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));

  select h.* into result
  from public.households h
  join public.household_members m on m.household_id = h.id
  where m.user_id = me
  order by m.joined_at, h.id
  limit 1;

  if result.id is null then
    insert into public.households (name, created_by)
    values ('Mitt hushåll', me)
    returning * into result;
  end if;

  return result;
end;
$$;

revoke execute on function public.get_or_create_household() from public;
grant execute on function public.get_or_create_household() to authenticated;

-- 2) Konton ska gå att radera. Gemensamma poster blir kvar i hushållet men
-- tappar kopplingen till personen som lade in dem.
alter table public.households alter column created_by drop not null;
alter table public.households drop constraint households_created_by_fkey;
alter table public.households add constraint households_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.bills alter column created_by drop not null;
alter table public.bills drop constraint bills_created_by_fkey;
alter table public.bills add constraint bills_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.chores alter column created_by drop not null;
alter table public.chores drop constraint chores_created_by_fkey;
alter table public.chores add constraint chores_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.shopping_items alter column created_by drop not null;
alter table public.shopping_items drop constraint shopping_items_created_by_fkey;
alter table public.shopping_items add constraint shopping_items_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.contracts alter column created_by drop not null;
alter table public.contracts drop constraint contracts_created_by_fkey;
alter table public.contracts add constraint contracts_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- Är personen ensam i hushållet raderas det med all data. Annars tar den
-- medlem som varit med längst över om ingen annan ägare finns.
create or replace function public.release_households_before_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.households h
  where exists (
      select 1 from public.household_members m
      where m.household_id = h.id and m.user_id = old.id
    )
    and not exists (
      select 1 from public.household_members m
      where m.household_id = h.id and m.user_id <> old.id
    );

  update public.household_members target
  set role = 'owner'
  from (
    select distinct on (other.household_id) other.household_id, other.user_id
    from public.household_members mine
    join public.household_members other
      on other.household_id = mine.household_id and other.user_id <> old.id
    where mine.user_id = old.id
      and mine.role = 'owner'
      and not exists (
        select 1 from public.household_members o
        where o.household_id = mine.household_id and o.user_id <> old.id and o.role = 'owner'
      )
    order by other.household_id, other.joined_at, other.user_id
  ) heir
  where target.household_id = heir.household_id and target.user_id = heir.user_id;

  return old;
end;
$$;

revoke execute on function public.release_households_before_profile_delete() from public;

create trigger profiles_release_households
before delete on public.profiles
for each row execute function public.release_households_before_profile_delete();

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
