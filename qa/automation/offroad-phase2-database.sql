-- Rollback-only check against the isolated testing backend.
begin;
do $$
declare
  owner_id constant uuid := '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
  other_id constant uuid := '00000000-0000-4000-a000-000000000021';
  event_id uuid;
  truck_stage uuid;
  buggy_stage uuid;
  truck_weekend uuid;
  buggy_weekend uuid;
  truck_trace uuid := gen_random_uuid();
  buggy_trace uuid := gen_random_uuid();
  tier text;
  saved_truck_count bigint;
  measurements constant jsonb := '{"onlyfast_setup_library_v1":{"version":1,"race_class":"Class 10","values":{"offroad_lf_compression_1":"1/4","offroad_rf_static_camber":"-0.75","offroad_rr_cv_plunge_full_droop":"0"}}}';
begin
  assert public.get_onlyfast_2027_environment()->>'project_ref'='mfzajhnfonrfuiwxgvhe';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  tier := public.onlyfast_subscription_tier(owner_id);
  select count(*) into saved_truck_count from public.race_setups where user_id=owner_id and race_class='Trophy Truck';
  set local role authenticated;

  assert public.change_active_race_class('Trophy Truck')->>'active_class'='Trophy Truck';
  insert into public.race_schedule(user_id,track,race_date)
  values(owner_id,'Class 10 rollback-only QA',current_date) returning id into event_id;
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,race_date,track_name,race_schedule_id,session_label,notes)
  values(owner_id,'Trophy Truck','base','Shared Schedule QA',current_date,'Class 10 rollback-only QA',event_id,'Stage 1','Truck only')
  returning id,race_weekend_id into truck_stage,truck_weekend;
  insert into public.track_trace_stage_recordings(id,user_id,setup_id,started_at,ended_at,samples)
  values(truck_trace,owner_id,truck_stage,now(),now(),'[{"latitude":32,"longitude":-115}]');
  assert (select race_class from public.track_trace_stage_recordings where id=truck_trace)='Trophy Truck';

  assert public.change_active_race_class('Class 10')->>'active_discipline'='offroad_rally';
  assert public.get_active_race_class_state()->>'active_class'='Class 10';
  assert public.onlyfast_subscription_tier(owner_id) is not distinct from tier;
  assert public.onlyfast_canonical_race_class('Class 7') is null;
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,custom_fields)
  values(owner_id,'Class 10','base_template','Class 10 rollback-only baseline',measurements);
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,race_date,track_name,race_schedule_id,session_label,custom_fields)
  values(owner_id,'Class 10','base','Shared Schedule QA',current_date,'Class 10 rollback-only QA',event_id,'Stage 1',measurements)
  returning id,race_weekend_id into buggy_stage,buggy_weekend;
  assert buggy_weekend is not null and truck_weekend is distinct from buggy_weekend, 'Class 10 shared a weekend ID with Trophy Truck';
  assert (select custom_fields from public.race_setups where id=buggy_stage)=measurements;
  assert (select notes from public.race_setups where id=truck_stage)='Truck only';
  assert (select count(*) from public.race_setups where user_id=owner_id and race_class='Trophy Truck')>=saved_truck_count;

  insert into public.track_trace_stage_recordings(id,user_id,race_class,started_at,ended_at,samples)
  values(buggy_trace,owner_id,'Class 10',now(),now(),'[{"latitude":32,"longitude":-115}]');
  begin
    update public.track_trace_stage_recordings set setup_id=truck_stage where id=buggy_trace;
    raise exception 'Cross-class stage link allowed';
  exception when insufficient_privilege then null;
  end;
  update public.track_trace_stage_recordings set setup_id=buggy_stage where id=buggy_trace;
  assert (select setup_id from public.track_trace_stage_recordings where id=buggy_trace)=buggy_stage;
  assert (select setup_id from public.track_trace_stage_recordings where id=truck_trace)=truck_stage;
  assert public.change_active_race_class('Trophy Truck')->>'active_class'='Trophy Truck';

  perform set_config('request.jwt.claim.sub', other_id::text, true);
  assert not onlyfast_private.offroad_beta_allowed();
  assert public.onlyfast_canonical_race_class('Class 10') is null;
  assert public.onlyfast_canonical_race_class('Trophy Truck') is null;
  assert public.onlyfast_canonical_race_class('GT3')='GT3';
  assert not exists(select 1 from public.track_trace_stage_recordings where id in (truck_trace,buggy_trace));
end $$;
rollback;
