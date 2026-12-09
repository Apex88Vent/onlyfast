begin;

alter table public.race_schedule
  add column if not exists race_class text,
  add column if not exists race_name text,
  add column if not exists recurring_series_id uuid;

create index race_schedule_user_series_idx
  on public.race_schedule (user_id, recurring_series_id)
  where recurring_series_id is not null;

create function public.create_recurring_race_series(
  p_series_id uuid,
  p_name text,
  p_track text,
  p_organization text,
  p_race_class text,
  p_start_date date,
  p_end_date date,
  p_repeat_weeks integer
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
  perform pg_advisory_xact_lock(hashtextextended('race_schedule_series:' || owner_id::text, 0));
  select count(*) into race_count
  from public.race_schedule
  where user_id = owner_id and recurring_series_id = p_series_id;
  if race_count > 0 then
    return race_count;
  end if;

  if series_class is null or not public.onlyfast_can_save_setup_class(owner_id, series_class) then
    raise exception 'Switch to an available car class before creating this series.' using errcode = '42501';
  end if;

  step_days := 7 * p_repeat_weeks;
  select min(race_date) into duplicate_date
  from public.race_schedule
  where user_id = owner_id
    and race_date between p_start_date and p_end_date
    and (race_date - p_start_date) % step_days = 0
    and lower(btrim(track)) = lower(series_track);

  if duplicate_date is not null then
    raise exception 'A race at this track is already scheduled for %. Review that race or change the series dates.',
      to_char(duplicate_date, 'YYYY-MM-DD') using errcode = '23505';
  end if;

  insert into public.race_schedule (
    user_id, race_date, track, organization, race_class, race_name, recurring_series_id, finishing_position
  )
  select owner_id, p_start_date + day_offset, series_track, nullif(btrim(p_organization), ''),
    series_class, series_name, p_series_id, 'TBD'
  from generate_series(0, p_end_date - p_start_date, step_days) as days(day_offset);

  get diagnostics race_count = row_count;
  return race_count;
end;
$$;

revoke all on function public.create_recurring_race_series(uuid, text, text, text, text, date, date, integer)
  from public, anon;
grant execute on function public.create_recurring_race_series(uuid, text, text, text, text, date, date, integer)
  to authenticated;

commit;
