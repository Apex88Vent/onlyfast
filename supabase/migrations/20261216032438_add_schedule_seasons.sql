begin;

create table public.race_seasons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  season_year integer not null,
  year_sequence integer not null default 1,
  archived_at timestamptz,
  unique (user_id, id),
  unique (user_id, season_year, year_sequence),
  check (year_sequence > 0)
);

create unique index race_seasons_one_active_per_user
  on public.race_seasons (user_id) where archived_at is null;

alter table public.race_seasons enable row level security;
revoke all on table public.race_seasons from public, anon, authenticated;
grant select on table public.race_seasons to authenticated;
create policy race_seasons_select_own on public.race_seasons
  for select to authenticated using ((select auth.uid()) = user_id);

alter table public.race_schedule add column season_id uuid;

-- All of a user's existing events stay together, even when they span several years.
insert into public.race_seasons (user_id, season_year)
select user_id, coalesce(extract(year from max(race_date)), extract(year from current_date))::integer
from public.race_schedule
group by user_id;

-- Preserve event metadata, including timestamps set by existing UPDATE triggers.
do $$
declare
  disabled_triggers text[];
  trigger_name text;
begin
  select array(
    select tgname::text from pg_catalog.pg_trigger
    where tgrelid = 'public.race_schedule'::regclass
      and not tgisinternal and tgenabled = 'O' and (tgtype & 16) <> 0
  ) into disabled_triggers;

  foreach trigger_name in array disabled_triggers loop
    execute format('alter table public.race_schedule disable trigger %I', trigger_name);
  end loop;

  update public.race_schedule as race
  set season_id = season.id
  from public.race_seasons as season
  where race.user_id = season.user_id;

  foreach trigger_name in array disabled_triggers loop
    execute format('alter table public.race_schedule enable trigger %I', trigger_name);
  end loop;
end;
$$;

alter table public.race_schedule
  alter column season_id set not null,
  add constraint race_schedule_season_owner_fkey
    foreign key (user_id, season_id) references public.race_seasons (user_id, id) on delete cascade;

create index race_schedule_season_date_idx
  on public.race_schedule (user_id, season_id, race_date, id);

create schema schedule_private;
revoke all on schema schedule_private from public, anon, authenticated;
grant usage on schema schedule_private to authenticated;

-- Called under the same per-owner lock as archive and series creation.
create function schedule_private.get_or_create_season(owner_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  active_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('race_season:' || owner_id::text, 0));
  select id into active_id
  from public.race_seasons
  where user_id = owner_id and archived_at is null;

  if active_id is null then
    insert into public.race_seasons (user_id, season_year)
    values (owner_id, extract(year from current_date)::integer)
    returning id into active_id;
  end if;
  return active_id;
end;
$$;

create function schedule_private.ensure_race_season()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Sign in to open your schedule.' using errcode = '42501';
  end if;
  return schedule_private.get_or_create_season(owner_id);
end;
$$;

create function public.ensure_race_season()
returns uuid
language sql
set search_path = ''
as $$
  select schedule_private.ensure_race_season();
$$;

create function schedule_private.archive_race_season(p_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  new_year integer := extract(year from current_date)::integer;
begin
  if owner_id is null then
    raise exception 'Sign in to end your season.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('race_season:' || owner_id::text, 0));

  update public.race_seasons
  set archived_at = clock_timestamp()
  where id = p_season_id and user_id = owner_id and archived_at is null;

  if not found then
    -- A retry for a season that already ended must leave the active season alone.
    if exists (select 1 from public.race_seasons where id = p_season_id and user_id = owner_id) then
      return;
    end if;
    raise exception 'This season is unavailable.' using errcode = '42501';
  end if;

  insert into public.race_seasons (user_id, season_year, year_sequence)
  select owner_id, new_year, coalesce(max(year_sequence), 0) + 1
  from public.race_seasons
  where user_id = owner_id and season_year = new_year;
end;
$$;

create function public.archive_race_season(p_season_id uuid)
returns void
language sql
set search_path = ''
as $$
  select schedule_private.archive_race_season(p_season_id);
$$;

-- Keep existing writers working, and serialize event writes with the archive
-- update using a lock that conflicts with a change to archived_at.
create function schedule_private.guard_schedule_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if owner_id is not null and new.user_id is distinct from owner_id then
      raise exception 'This schedule belongs to another account.' using errcode = '42501';
    end if;
    if new.season_id is null then
      new.season_id := schedule_private.get_or_create_season(new.user_id);
    end if;
  elsif owner_id is null or pg_trigger_depth() > 1 then
    -- Permit server maintenance and cascading account deletion.
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  elsif tg_op = 'UPDATE' and
    (new.season_id is distinct from old.season_id or new.user_id is distinct from old.user_id) then
    raise exception 'A scheduled race cannot be moved to another season.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    perform 1 from public.race_seasons
    where id = new.season_id and user_id = new.user_id and archived_at is null
    for share;
  else
    perform 1 from public.race_seasons
    where id = old.season_id and user_id = old.user_id and archived_at is null
    for share;
  end if;
  if not found then
    raise exception 'This season is archived or unavailable. Reopen Schedule to refresh it.' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on all functions in schema schedule_private from public, anon, authenticated;
revoke all on function public.ensure_race_season(), public.archive_race_season(uuid) from public, anon, authenticated;
grant execute on function schedule_private.ensure_race_season(), schedule_private.archive_race_season(uuid),
  public.ensure_race_season(), public.archive_race_season(uuid) to authenticated;

create trigger guard_schedule_write
  before insert or update or delete on public.race_schedule
  for each row execute function schedule_private.guard_schedule_write();

drop function public.create_recurring_race_series(uuid, text, text, text, text, date, date, integer);

create function public.create_recurring_race_series(
  p_series_id uuid,
  p_name text,
  p_track text,
  p_organization text,
  p_race_class text,
  p_start_date date,
  p_end_date date,
  p_repeat_weeks integer,
  p_season_id uuid default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  series_name text := nullif(btrim(p_name), '');
  series_track text := nullif(btrim(p_track), '');
  series_class text := nullif(btrim(p_race_class), '');
  active_id uuid;
  step_days integer;
  duplicate_date date;
  race_count integer;
begin
  if owner_id is null then
    raise exception 'Sign in to create a race series.' using errcode = '42501';
  end if;
  if p_series_id is null or series_name is null or series_track is null then
    raise exception 'Enter a series name and track.' using errcode = '22023';
  end if;
  if p_start_date is null or p_end_date is null
     or p_start_date < date '0001-01-01' or p_end_date > date '9999-12-31'
     or p_end_date < p_start_date then
    raise exception 'Choose valid series dates with the end on or after the start.' using errcode = '22023';
  end if;
  if p_repeat_weeks is null or p_repeat_weeks not between 1 and 12 then
    raise exception 'Choose a repeat interval from 1 to 12 weeks.' using errcode = '22023';
  end if;

  -- Serialize series submissions for this owner, including retries after a lost response.
  perform pg_advisory_xact_lock(hashtextextended('race_season:' || owner_id::text, 0));
  select count(*) into race_count
  from public.race_schedule
  where user_id = owner_id and recurring_series_id = p_series_id;
  if race_count > 0 then
    return race_count;
  end if;

  if series_class is null or not public.onlyfast_can_save_setup_class(owner_id, series_class) then
    raise exception 'Switch to an available car class before creating this series.' using errcode = '42501';
  end if;

  active_id := public.ensure_race_season();
  if p_season_id is not null and p_season_id <> active_id then
    raise exception 'This season has ended. Reopen Schedule to refresh it.' using errcode = '42501';
  end if;

  step_days := 7 * p_repeat_weeks;
  select min(race_date) into duplicate_date
  from public.race_schedule
  where user_id = owner_id
    and season_id = active_id
    and race_date between p_start_date and p_end_date
    and (race_date - p_start_date) % step_days = 0
    and lower(btrim(track)) = lower(series_track);

  if duplicate_date is not null then
    raise exception 'A race at this track is already scheduled for %. Review that race or change the series dates.',
      to_char(duplicate_date, 'YYYY-MM-DD') using errcode = '23505';
  end if;

  insert into public.race_schedule (
    user_id, season_id, race_date, track, organization, race_class, race_name, recurring_series_id, finishing_position
  )
  select owner_id, active_id, p_start_date + day_offset, series_track, nullif(btrim(p_organization), ''),
    series_class, series_name, p_series_id, 'TBD'
  from generate_series(0, p_end_date - p_start_date, step_days) as days(day_offset);

  get diagnostics race_count = row_count;
  return race_count;
end;
$$;

revoke all on function public.create_recurring_race_series(uuid, text, text, text, text, date, date, integer, uuid)
  from public, anon;
grant execute on function public.create_recurring_race_series(uuid, text, text, text, text, date, date, integer, uuid)
  to authenticated;

commit;
