-- Run after the testing migration. This exercise
-- rolls back vehicle selection and its synthetic data, including stage links.
begin;
do $$
declare
  owner_id constant uuid := '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
  other_id constant uuid := '00000000-0000-4000-a000-000000000021';
  recording_id constant uuid := '00000000-0000-4000-a000-000000000022';
  event_id uuid;
  stage_one uuid;
  stage_two uuid;
  owner_tier text;
  state jsonb;
begin
  assert public.get_onlyfast_2027_environment()->>'project_ref'='mfzajhnfonrfuiwxgvhe', 'Wrong backend';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert onlyfast_private.offroad_beta_allowed(), 'Existing owner lacks the beta feature';
  owner_tier := public.onlyfast_subscription_tier(owner_id);
  assert public.onlyfast_canonical_race_class('Trophy Truck 2WD') is null, 'Placeholder class enabled';
  state := public.change_active_race_class('Trophy Truck');
  assert state->>'active_class'='Trophy Truck' and state->>'active_discipline'='offroad_rally', 'Vehicle selection failed';
  assert onlyfast_private.offroad_recording_allowed(), 'Track Trace access denied';
  assert public.onlyfast_subscription_tier(owner_id) is not distinct from owner_tier, 'Entitlement changed';

  set local role authenticated;
  insert into public.race_schedule(user_id,track,race_date)
  values (owner_id,'Offroad transaction QA',current_date) returning id into event_id;
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,notes)
  values (owner_id,'Trophy Truck','base_template','Offroad QA baseline','Original baseline note');
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,race_date,track_name,race_schedule_id,session_label,notes)
  values (owner_id,'Trophy Truck','base','Offroad QA event',current_date,'Offroad transaction QA',event_id,'Stage 1','Start note') returning id into stage_one;
  insert into public.race_setups(user_id,race_class,setup_type,setup_name,race_date,track_name,race_schedule_id,session_label,notes)
  values (owner_id,'Trophy Truck','heat','Offroad QA event',current_date,'Offroad transaction QA',event_id,'Stage 2','Finish note') returning id into stage_two;
  assert (select notes from public.race_setups where id=stage_one)='Start note', 'Stage 1 did not retain its note';
  assert (select notes from public.race_setups where id=stage_two)='Finish note', 'Stage 2 did not retain its note';
  insert into public.track_trace_stage_recordings(id,user_id,started_at,ended_at,samples)
  values (recording_id,owner_id,now(),now(),'[{"latitude":32,"longitude":-115,"speed":null}]');
  assert exists(select 1 from public.track_trace_stage_recordings where id=recording_id), 'Owner cannot reopen a recording';
  update public.track_trace_stage_recordings set setup_id=stage_two where id=recording_id;
  assert (select setup_id from public.track_trace_stage_recordings where id=recording_id)=stage_two, 'Stage link was not retained';
  delete from public.race_setups where id=stage_two;
  assert exists(select 1 from public.track_trace_stage_recordings where id=recording_id and setup_id is null), 'Deleting a stage lost its recording';
  begin
    update public.track_trace_stage_recordings set samples='[]' where id=recording_id;
    raise exception 'Recorded points were editable';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', other_id::text, true);
  assert not onlyfast_private.offroad_beta_allowed(), 'Another account has Offroad/Rally permission';
  assert public.onlyfast_canonical_race_class('Trophy Truck') is null, 'Unauthorized class resolved';
  assert public.onlyfast_canonical_race_class('GT3')='GT3', 'An existing class is unavailable';
  assert not exists(select 1 from public.track_trace_stage_recordings where id=recording_id), 'Recording exposed to another account';
  begin
    insert into public.track_trace_stage_recordings(id,user_id,started_at,ended_at,samples)
    values (gen_random_uuid(),owner_id,now(),now(),'[{"latitude":32,"longitude":-115}]');
    raise exception 'Unauthorized insert was allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  state := public.change_active_race_class('GT3');
  assert state->>'active_class'='GT3', 'Cannot leave Offroad/Rally';
  assert not onlyfast_private.offroad_recording_allowed(), 'Stage Recording remained active in another discipline';
end;
$$;
rollback;
