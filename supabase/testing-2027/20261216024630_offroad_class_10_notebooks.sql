-- Phase 2 of the Offroad/Rally beta. Existing setup JSON needs no rewrite.
begin;
do $$ begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then
    raise exception 'TESTING_PROJECT_REQUIRED';
  end if;
end $$;

create function onlyfast_private.is_offroad_beta_class(p_class text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(p_class in ('Trophy Truck','Class 10'),false);
$$;
revoke all on function onlyfast_private.is_offroad_beta_class(text) from public,anon;
grant execute on function onlyfast_private.is_offroad_beta_class(text) to authenticated;

alter policy offroad_beta_setup_guard on public.race_setups
using (not onlyfast_private.is_offroad_class(race_class) or (
  user_id=(select auth.uid()) and onlyfast_private.is_offroad_beta_class(race_class)
  and (select onlyfast_private.offroad_beta_allowed())
))
with check (not onlyfast_private.is_offroad_class(race_class) or (
  user_id=(select auth.uid()) and onlyfast_private.is_offroad_beta_class(race_class)
  and (select onlyfast_private.offroad_beta_allowed())
));

-- On the same published race schedule, Class 10 gets its own weekend alias.
-- Keep the original Trophy Truck aliases and all existing weekend IDs.
create or replace function onlyfast_private.setup_2027_alias_keys(p_row jsonb)
returns text[] language sql immutable set search_path='' as $$
  select array_remove(array[
    case when nullif(p_row->>'race_schedule_id','') is not null
      then case when p_row->>'race_class'='Class 10' then 'class-10|' else '' end
        ||'schedule|'||(p_row->>'race_schedule_id') end,
    case when nullif(trim(p_row->>'track_name'),'') is not null and nullif(p_row->>'race_date','') is not null
      then 'event|'||lower(trim(p_row->>'race_class'))||'|'||lower(trim(p_row->>'track_name'))||'|'||(p_row->>'race_date')
      else 'name|'||lower(trim(p_row->>'race_class'))||'|'||lower(trim(p_row->>'setup_name')) end
  ],null);
$$;

-- Retain the original uniqueness rule for existing classes. Class 10 may
-- save its own stage at the same event without claiming the legacy slot.
create unique index race_setups_schedule_vehicle_session_uidx
  on public.race_setups (user_id, race_schedule_id, setup_type, (case when race_class='Class 10' then 1 else 0 end))
  where race_schedule_id is not null;
drop index public.race_setups_schedule_session_uidx;

-- The prior beta could only record Trophy Truck. A constant default retains
-- that identity for its history and for older clients still on that class.
alter table public.track_trace_stage_recordings
  add column race_class text not null default 'Trophy Truck'
  check (race_class in ('Trophy Truck','Class 10'));
create index track_trace_stage_recordings_class_history
  on public.track_trace_stage_recordings(user_id, race_class, started_at desc);

create function onlyfast_private.active_offroad_recording_class()
returns text language sql stable security definer set search_path='' as $$
  select s.active_race_class from public.user_subscriptions s
  where s.user_id=auth.uid() and s.active_racing_discipline='offroad_rally'
    and onlyfast_private.is_offroad_beta_class(s.active_race_class)
    and onlyfast_private.offroad_beta_allowed();
$$;
revoke all on function onlyfast_private.active_offroad_recording_class() from public,anon;
grant execute on function onlyfast_private.active_offroad_recording_class() to authenticated;

create or replace function onlyfast_private.offroad_recording_allowed()
returns boolean language sql stable security definer set search_path='' as $$
  select onlyfast_private.active_offroad_recording_class() is not null;
$$;

create function onlyfast_private.offroad_stage_link_allowed(p_setup_id uuid, p_race_class text)
returns boolean language sql stable security definer set search_path='' as $$
  select p_setup_id is null or exists (
    select 1 from public.race_setups s where s.id=p_setup_id and s.user_id=auth.uid()
    and s.race_class=p_race_class and s.race_weekend_id is not null
    and onlyfast_private.setup_archived_at(s.user_id,s.id) is null
    and s.setup_type in ('base','heat','main','extra1','extra2','extra3')
  );
$$;
revoke all on function onlyfast_private.offroad_stage_link_allowed(uuid,text) from public,anon;
grant execute on function onlyfast_private.offroad_stage_link_allowed(uuid,text) to authenticated;

alter policy stage_recording_create on public.track_trace_stage_recordings
with check (user_id=(select auth.uid()) and race_class=(select onlyfast_private.active_offroad_recording_class())
  and onlyfast_private.offroad_stage_link_allowed(setup_id,race_class));
alter policy stage_recording_link on public.track_trace_stage_recordings
using (user_id=(select auth.uid()) and race_class=(select onlyfast_private.active_offroad_recording_class()))
with check (user_id=(select auth.uid()) and race_class=(select onlyfast_private.active_offroad_recording_class())
  and onlyfast_private.offroad_stage_link_allowed(setup_id,race_class));

create or replace function onlyfast_private.guard_offroad_selection()
returns trigger language plpgsql set search_path='' as $$
begin
  if (new.active_racing_discipline='offroad_rally' or onlyfast_private.is_offroad_class(new.active_race_class))
     and (tg_op='INSERT' or (new.active_racing_discipline,new.active_race_class) is distinct from (old.active_racing_discipline,old.active_race_class)) then
    if not onlyfast_private.is_offroad_beta_class(new.active_race_class) or new.active_racing_discipline is distinct from 'offroad_rally'
       or new.user_id is distinct from auth.uid() or not onlyfast_private.offroad_beta_allowed() then
      raise exception 'OFFROAD_BETA_REQUIRED' using errcode='42501';
    end if;
  end if;
  if (new.onboarding_discipline='offroad_rally' or onlyfast_private.is_offroad_class(new.onboarding_race_class))
     and (tg_op='INSERT' or (new.onboarding_discipline,new.onboarding_race_class) is distinct from (old.onboarding_discipline,old.onboarding_race_class)) then
    if (new.onboarding_race_class is not null and not onlyfast_private.is_offroad_beta_class(new.onboarding_race_class))
       or new.onboarding_discipline is distinct from 'offroad_rally'
       or new.user_id is distinct from auth.uid() or not onlyfast_private.offroad_beta_allowed() then
      raise exception 'OFFROAD_BETA_REQUIRED' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.onlyfast_canonical_race_class(p_class text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select class_name from unnest(array[
    'Custom Car', 'Dwarf Cars', 'Late Model', 'Lightning Sprints', 'Midgets',
    'Modified', 'Non-Wing Sprint Cars', 'Pro Stock', 'Pure Stock', 'Sport Compact', 'Sport Mod',
    'Legends',
    'Pavement Late Model',
    'Pavement Modified',
    'Stock Car / ARCA',
    'Street Stock / Sportsman',
    'Mini Stock / Compact',
    'GT3',
    'GT4',
    'Prototype',
    'Radical / Sports Racer',
    'Touring Car',
    'Production Track Car',
    'Time Attack',
    'Formula Ford 1600 / FF1600',
    'Formula Ford 2000 / FF2000',
    'Formula Continental',
    'F2000',
    'Formula Mazda',
    'Formula Vee',
    'Formula Atlantic',
    'Formula 4',
    'Junior Formula',
    'Road Racing / Superbike',
    'Supersport',
    'Track Day Motorcycle',
    'Supermoto',
    'Flat Track',
    'Mini Moto',
    'Motocross',
    'RC 1/8 Buggy',
    'RC 1/10 Buggy',
    'RC 1/10 4WD Buggy',
    'RC Short Course',
    'RC Touring Car',
    'RC Oval',
    'Winged Sprint Cars',
    'Shifter Kart',
    'Clutch Kart',
    'road_spec_miata',
    'road_gt3',
    'road_gt4',
    'road_prototypes',
    'road_formula_winged',
    'road_formula_non_winged',
    'road_karts',
    'road_legends',
    'road_tcr',
    'road_ta2', 'Trophy Truck', 'Class 10'
  ]::text[]) classes(class_name)
  where lower(class_name) = lower(trim(coalesce(p_class, '')))
    and (not onlyfast_private.is_offroad_beta_class(class_name) or onlyfast_private.offroad_beta_allowed())
    and (not public.onlyfast_is_development_setup_class(class_name)
      or public.onlyfast_can_use_setup_library())
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.onlyfast_race_discipline(p_class text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when onlyfast_private.is_offroad_beta_class(p_class) then 'offroad_rally'
    when p_class = any(array['Legends','Pavement Late Model','Pavement Modified','Stock Car / ARCA','Street Stock / Sportsman','Mini Stock / Compact']) then 'pavement_oval'
    when p_class = any(array['road_spec_miata','road_gt3','road_gt4','road_prototypes','road_formula_winged','road_formula_non_winged','road_karts','road_legends','road_tcr','road_ta2','GT3','GT4','Prototype','Radical / Sports Racer','Touring Car','Production Track Car','Time Attack','Formula Ford 1600 / FF1600','Formula Ford 2000 / FF2000','Formula Continental','F2000','Formula Mazda','Formula Vee','Formula Atlantic','Formula 4','Junior Formula','Shifter Kart','Clutch Kart']) then 'road_course'
    when p_class = any(array['Road Racing / Superbike','Supersport','Track Day Motorcycle','Supermoto','Flat Track','Mini Moto','Motocross']) then 'motorcycle'
    when p_class = any(array['RC 1/8 Buggy','RC 1/10 Buggy','RC 1/10 4WD Buggy','RC Short Course','RC Touring Car','RC Oval']) then 'rc'
    when p_class is not null then 'dirt_oval'
    else null
  end;
$function$;

notify pgrst, 'reload schema';
commit;
