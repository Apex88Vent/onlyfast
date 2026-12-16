-- Backward-compatible additions for the isolated 2027 testing project.
begin;
do $$ begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then
    raise exception 'TESTING_PROJECT_REQUIRED';
  end if;
end $$;

insert into public.beta_feature_definitions(feature_key, description)
values ('offroad_rally_beta', 'Offroad/Rally Trophy Truck beta')
on conflict (feature_key) do nothing;

-- The existing account beta deployment uses this verified owner UUID on the
-- testing project. Add one flag without changing membership or account data.
insert into public.user_feature_flags(user_id, feature_key, enabled)
select b.user_id, 'offroad_rally_beta', true
from public.beta_tester_accounts b
join public.user_feature_flags f on f.user_id=b.user_id and f.feature_key='test_account_full_access' and f.enabled
where b.user_id='05d41970-fc36-406a-a5ca-8ff92fd3ed8f'
  and b.is_test_account and b.beta_features_enabled and b.tester_kind='experimental'
on conflict (user_id, feature_key) do nothing;

create function onlyfast_private.offroad_beta_allowed()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(auth.uid()='05d41970-fc36-406a-a5ca-8ff92fd3ed8f' and exists (
    select 1 from public.beta_tester_accounts b
    join public.user_feature_flags f on f.user_id=b.user_id and f.feature_key='offroad_rally_beta' and f.enabled
    join public.user_feature_flags full_access on full_access.user_id=b.user_id and full_access.feature_key='test_account_full_access' and full_access.enabled
    where b.user_id=auth.uid() and b.is_test_account and b.beta_features_enabled and b.tester_kind='experimental'
  ), false);
$$;
revoke all on function onlyfast_private.offroad_beta_allowed() from public,anon;
grant execute on function onlyfast_private.offroad_beta_allowed() to authenticated;

create function onlyfast_private.is_offroad_class(p_class text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(lower(trim(p_class)) = any(array[
    'trophy truck','trophy truck 2wd','trophy truck legends','class 1','trophy truck spec',
    'class 3','class 5','class 5-1600','class 7','class 7f','class 7sx','class 8','class 9',
    'class 10','class 11','score lites','pro truck','sportsman unlimited truck','sportsman buggy',
    'class 1/2-1600','class 1700 - jeepspeed challenge','sportsman limited truck','class 3000 - trophy lite',
    'class 3700 - jeepspeed outlaw','class 4400 - hammer truck','class 4700 - jeepspeed trophy',
    'rally','rallycross'
  ]), false);
$$;
revoke all on function onlyfast_private.is_offroad_class(text) from public,anon;
grant execute on function onlyfast_private.is_offroad_class(text) to authenticated;

-- Existing membership and CRUD policies still apply through this restrictive
-- policy. It also covers Team/Factory access and shared setup reads.
create policy offroad_beta_setup_guard on public.race_setups as restrictive for all to authenticated
using (not onlyfast_private.is_offroad_class(race_class) or (
  user_id=(select auth.uid()) and race_class='Trophy Truck' and (select onlyfast_private.offroad_beta_allowed())
))
with check (not onlyfast_private.is_offroad_class(race_class) or (
  user_id=(select auth.uid()) and race_class='Trophy Truck' and (select onlyfast_private.offroad_beta_allowed())
));

-- The SQL guard also applies to legacy or direct vehicle writes. Existing rows
-- don't require a data rewrite. The normal class-change RPC owns selection.
create function onlyfast_private.guard_offroad_selection()
returns trigger language plpgsql set search_path='' as $$
begin
  if (new.active_racing_discipline='offroad_rally' or onlyfast_private.is_offroad_class(new.active_race_class))
     and (tg_op='INSERT' or (new.active_racing_discipline,new.active_race_class) is distinct from (old.active_racing_discipline,old.active_race_class)) then
    if new.active_race_class is distinct from 'Trophy Truck' or new.active_racing_discipline is distinct from 'offroad_rally'
       or new.user_id is distinct from auth.uid() or not onlyfast_private.offroad_beta_allowed() then
      raise exception 'OFFROAD_BETA_REQUIRED' using errcode='42501';
    end if;
  end if;
  if (new.onboarding_discipline='offroad_rally' or onlyfast_private.is_offroad_class(new.onboarding_race_class))
     and (tg_op='INSERT' or (new.onboarding_discipline,new.onboarding_race_class) is distinct from (old.onboarding_discipline,old.onboarding_race_class)) then
    if (new.onboarding_race_class is not null and new.onboarding_race_class is distinct from 'Trophy Truck')
       or new.onboarding_discipline is distinct from 'offroad_rally'
       or new.user_id is distinct from auth.uid() or not onlyfast_private.offroad_beta_allowed() then
      raise exception 'OFFROAD_BETA_REQUIRED' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function onlyfast_private.guard_offroad_selection() from public,anon,authenticated;
create trigger guard_offroad_selection after insert or update of active_racing_discipline,active_race_class,onboarding_discipline,onboarding_race_class
on public.user_subscriptions for each row execute function onlyfast_private.guard_offroad_selection();

-- Stage telemetry is independently reviewable. It has no track-map foreign
-- key, circuit session, lap data, sharing, or public catalog surface.
create table public.track_trace_stage_recordings (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  setup_id uuid references public.race_setups(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz not null check (ended_at >= started_at),
  samples jsonb not null check (jsonb_typeof(samples)='array' and jsonb_array_length(samples)>0)
);
create index track_trace_stage_recordings_owner_history on public.track_trace_stage_recordings(user_id, started_at desc);
create index track_trace_stage_recordings_setup_id on public.track_trace_stage_recordings(setup_id) where setup_id is not null;
alter table public.track_trace_stage_recordings enable row level security;
revoke all on public.track_trace_stage_recordings from public,anon,authenticated;
grant select,insert on public.track_trace_stage_recordings to authenticated;
grant update(setup_id) on public.track_trace_stage_recordings to authenticated;

create function onlyfast_private.offroad_recording_allowed()
returns boolean language sql stable security definer set search_path='' as $$
  select onlyfast_private.offroad_beta_allowed() and exists (
    select 1 from public.user_subscriptions s where s.user_id=auth.uid()
    and s.active_racing_discipline='offroad_rally' and s.active_race_class='Trophy Truck'
  );
$$;
revoke all on function onlyfast_private.offroad_recording_allowed() from public,anon;
grant execute on function onlyfast_private.offroad_recording_allowed() to authenticated;

create policy stage_recording_read on public.track_trace_stage_recordings for select to authenticated
using (user_id=(select auth.uid()) and (select onlyfast_private.offroad_recording_allowed()));

create function onlyfast_private.offroad_stage_link_allowed(p_setup_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_setup_id is null or exists (
    select 1 from public.race_setups s where s.id=p_setup_id and s.user_id=auth.uid()
    and s.race_class='Trophy Truck' and s.race_weekend_id is not null
    and onlyfast_private.setup_archived_at(s.user_id,s.id) is null
    and s.setup_type in ('base','heat','main','extra1','extra2','extra3')
  );
$$;
revoke all on function onlyfast_private.offroad_stage_link_allowed(uuid) from public,anon;
grant execute on function onlyfast_private.offroad_stage_link_allowed(uuid) to authenticated;

create policy stage_recording_create on public.track_trace_stage_recordings for insert to authenticated
with check (user_id=(select auth.uid()) and (select onlyfast_private.offroad_recording_allowed())
  and onlyfast_private.offroad_stage_link_allowed(setup_id));
create policy stage_recording_link on public.track_trace_stage_recordings for update to authenticated
using (user_id=(select auth.uid()) and (select onlyfast_private.offroad_recording_allowed()))
with check (user_id=(select auth.uid()) and (select onlyfast_private.offroad_recording_allowed())
  and onlyfast_private.offroad_stage_link_allowed(setup_id));

-- Extend the existing canonical class and onboarding validators.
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
    'road_ta2', 'Trophy Truck'
  ]::text[]) classes(class_name)
  where lower(class_name) = lower(trim(coalesce(p_class, '')))
    and (class_name <> 'Trophy Truck' or onlyfast_private.offroad_beta_allowed())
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
    when p_class='Trophy Truck' then 'offroad_rally'
    when p_class = any(array['Legends','Pavement Late Model','Pavement Modified','Stock Car / ARCA','Street Stock / Sportsman','Mini Stock / Compact']) then 'pavement_oval'
    when p_class = any(array['road_spec_miata','road_gt3','road_gt4','road_prototypes','road_formula_winged','road_formula_non_winged','road_karts','road_legends','road_tcr','road_ta2','GT3','GT4','Prototype','Radical / Sports Racer','Touring Car','Production Track Car','Time Attack','Formula Ford 1600 / FF1600','Formula Ford 2000 / FF2000','Formula Continental','F2000','Formula Mazda','Formula Vee','Formula Atlantic','Formula 4','Junior Formula','Shifter Kart','Clutch Kart']) then 'road_course'
    when p_class = any(array['Road Racing / Superbike','Supersport','Track Day Motorcycle','Supermoto','Flat Track','Mini Moto','Motocross']) then 'motorcycle'
    when p_class = any(array['RC 1/8 Buggy','RC 1/10 Buggy','RC 1/10 4WD Buggy','RC Short Course','RC Touring Car','RC Oval']) then 'rc'
    when p_class is not null then 'dirt_oval'
    else null
  end;
$function$;

CREATE OR REPLACE FUNCTION onlyfast_private.save_racing_onboarding_progress(p_step text, p_discipline text, p_class text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_s public.user_subscriptions%rowtype;
  v_class text;
begin
  if v_uid is null then raise exception 'CLASS_AUTH_REQUIRED'; end if;
  if p_step not in ('discipline','vehicle','plan') or p_step is null then raise exception 'ONBOARDING_STEP_INVALID'; end if;
  if (public.get_active_race_class_state() ->> 'onboarding_step') = 'complete' then return public.get_active_race_class_state(); end if;
  insert into public.user_subscriptions(user_id, plan, status, onboarding_step)
    values(v_uid, 'free', 'inactive', 'tutorial') on conflict(user_id) do nothing;
  select * into v_s from public.user_subscriptions where user_id = v_uid for update;
  if (public.get_active_race_class_state() ->> 'onboarding_step') = 'complete' then
    return public.get_active_race_class_state();
  end if;
  if p_step in ('vehicle','plan') and (p_discipline is null or p_discipline not in ('dirt_oval','pavement_oval','road_course','motorcycle','rc','offroad_rally')) then
    raise exception 'DISCIPLINE_INVALID';
  end if;
  if p_discipline='offroad_rally' and p_step in ('vehicle','plan') and not onlyfast_private.offroad_beta_allowed() then
    raise exception 'OFFROAD_BETA_REQUIRED' using errcode='42501';
  end if;
  if p_step = 'plan' then
    v_class := public.onlyfast_canonical_race_class(p_class);
    if v_class is null or public.onlyfast_race_discipline(v_class) is distinct from p_discipline then raise exception 'CLASS_INVALID'; end if;
  end if;
  update public.user_subscriptions set
    onboarding_step = p_step,
    onboarding_discipline = case when p_step = 'discipline' then null else p_discipline end,
    onboarding_race_class = case when p_step = 'plan' then v_class else null end
  where user_id = v_uid;
  return public.get_active_race_class_state();
end;
$function$;

notify pgrst, 'reload schema';
commit;
