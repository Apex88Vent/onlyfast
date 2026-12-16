-- Scoped to synthetic accounts and rolled back. Run against the candidate schema.
-- These overrides are visible only within the rollback transaction. The seven
-- persistent release controls are never updated by this rehearsal.
begin;
set local lock_timeout='4s';
set local statement_timeout='35s';
do $held$ begin
  if (select count(*) from onlyfast_private.billing2027_release_controls where enabled)<>1
    or not onlyfast_private.billing2027_feature_enabled('ingestion') then
    raise exception 'Expected the production release controls to be held';
  end if;
end $held$;

create or replace function onlyfast_private.billing2027_release_started()
returns boolean language sql stable set search_path='' as $$
  select coalesce(auth.uid() in ('610f0000-0000-4000-8000-000000000001','610f0000-0000-4000-8000-000000000002',
    '610f0000-0000-4000-8000-000000000003'),false);
$$;
create or replace function onlyfast_private.billing2027_feature_enabled(p_control text)
returns boolean language sql stable set search_path='' as $$
  select coalesce((select enabled from onlyfast_private.billing2027_release_controls where control=p_control),false)
    or (p_control in ('entitlement_enforcement','track_trace') and onlyfast_private.billing2027_release_started());
$$;

insert into auth.users(id) values
  ('610f0000-0000-4000-8000-000000000001'),('610f0000-0000-4000-8000-000000000002'),('610f0000-0000-4000-8000-000000000003');
insert into public.user_subscriptions(user_id,plan,status,active_race_class) values
  ('610f0000-0000-4000-8000-000000000001','free','active','Dwarf Cars'),
  ('610f0000-0000-4000-8000-000000000002','free','active','Dwarf Cars'),
  ('610f0000-0000-4000-8000-000000000003','free','active','Dwarf Cars')
on conflict(user_id) do update set active_race_class=excluded.active_race_class;

insert into onlyfast_private.billing2027_provider_state
  (user_id,provider,provider_key,registry_id,status,started_at,expires_at,observed_at,price_unit,transaction_id)
select v.uid,'revenuecat',p.store||':'||p.product_id,p.id,'active',now()-interval '7 days',
  now()+interval '7 days',now(),'major','onlyfast-integration-'||v.uid||'-'||p.tier
from (values
  ('610f0000-0000-4000-8000-000000000001'::uuid,'app.onlyfast.2027.sportsman'),
  ('610f0000-0000-4000-8000-000000000001'::uuid,'app.onlyfast.2027.factory'),
  ('610f0000-0000-4000-8000-000000000002'::uuid,'app.onlyfast.2027.pro_monthly'),
  ('610f0000-0000-4000-8000-000000000003'::uuid,'app.onlyfast.2027.pro_monthly')
) v(uid,sku) join onlyfast_private.billing2027_products p on p.product_id=v.sku and p.environment='production';

insert into public.race_setups(id,user_id,setup_type,setup_name,race_class,notes) values
 ('610f0000-0000-4000-8000-000000000010','610f0000-0000-4000-8000-000000000001','base_template','[BASE TEMPLATE] Fixture A','Dwarf Cars','Original fixture notes'),
 ('610f0000-0000-4000-8000-000000000011','610f0000-0000-4000-8000-000000000001','base_template','[BASE TEMPLATE] Fixture B','Dwarf Cars','Original second notes');

insert into public.onlylaps_track_maps(id,user_id,created_by,name,track_name,source,is_active,is_open_route,area_key,center_lat,center_lng,bbox,start_finish_path)
values('610f0000-0000-4000-8000-000000000030','610f0000-0000-4000-8000-000000000002','610f0000-0000-4000-8000-000000000002',
  'Synthetic legacy owned circuit','Synthetic legacy owned circuit','track_scan',true,false,'35_-118',35,-118,'{}',
  '[{"lat":35,"lng":-118},{"lat":35.0001,"lng":-117.9999}]');

update onlyfast_private.billing2027_provider_state set status='expired',expires_at=now()-interval '1 second'
where user_id='610f0000-0000-4000-8000-000000000001' and provider_key='app_store:app.onlyfast.2027.factory';

select set_config('request.jwt.claim.sub','610f0000-0000-4000-8000-000000000001',true),
   set_config('request.jwt.claims','{"sub":"610f0000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
do $archive$ declare target constant uuid:='610f0000-0000-4000-8000-000000000010'; state jsonb; selected_class text; begin
  state:=public.get_onlyfast_2027_account_access();
  if state->>'tier' is distinct from 'sportsman' or state->>'selection_required' is distinct from 'true' then
    raise exception 'Factory downgrade did not require class selection: %',state;
  end if;
  if (select count(*) from public.race_setups where id=target)<>1
    or public.get_onlyfast_2027_setup_edit_state(target)->>'editable' is distinct from 'false' then
    raise exception 'Historical setup did not stay readable and locked';
  end if;
  selected_class:=public.choose_onlyfast_2027_class('Dwarf Cars');
  state:=public.get_onlyfast_2027_account_access();
  if selected_class is distinct from 'Dwarf Cars' or state->>'selection_required' is distinct from 'false' then
    raise exception 'Class confirmation did not unlock the selected class: %, %',selected_class,state;
  end if;
  begin perform public.choose_onlyfast_2027_class('Dwarf Cars');
    raise exception 'Repeated class selection succeeded';
  exception when insufficient_privilege then null; end;
  state:=public.set_onlyfast_setup_archive(target,true);
  if state->>'changed' is distinct from 'true' then raise exception 'Archive did not persist: %',state; end if;
  state:=public.set_onlyfast_setup_archive(target,true);
  if state->>'changed' is distinct from 'false' then raise exception 'Archive retry was not idempotent: %',state; end if;
  state:=public.get_onlyfast_2027_setup_edit_state(target);
  if state->>'readable' is distinct from 'false' or state->>'reason' is distinct from 'archived'
    or state#>>'{counts,base}' is distinct from '1' or exists(select 1 from public.race_setups where id=target) then
    raise exception 'Sportsman archive disclosed contents or failed to release a slot: %',state;
  end if;
  if (select count(*) from jsonb_array_elements(public.list_user_setup_summaries()) s
    where s->>'id'=target::text and s->>'archived_at' is not null)<>1 then raise exception 'Archived setup summary missing'; end if;
  begin perform public.set_onlyfast_setup_archive(target,false); raise exception 'Sportsman restored a setup';
  exception when insufficient_privilege then null; end;
  begin perform public.search_track_trace_tracks('',0,'community'); raise exception 'Sportsman opened the community catalog';
  exception when insufficient_privilege then null; end;
end $archive$;

reset role;
insert into onlyfast_private.billing2027_provider_state
  (user_id,provider,provider_key,registry_id,status,started_at,expires_at,observed_at,price_unit,transaction_id)
select '610f0000-0000-4000-8000-000000000001','revenuecat',store||':'||product_id,id,'active',now(),
  now()+interval '7 days',now(),'major','onlyfast-integration-pro-upgrade'
from onlyfast_private.billing2027_products where product_id='app.onlyfast.2027.pro_monthly' and environment='production';
set local role authenticated;
do $restore$ declare target constant uuid:='610f0000-0000-4000-8000-000000000010'; state jsonb; begin
  if public.get_onlyfast_2027_setup_edit_state(target)->>'readable' is distinct from 'true' then raise exception 'Pro could not view the archive'; end if;
  state:=public.set_onlyfast_setup_archive(target,false);
  if state->>'changed' is distinct from 'true'
    or (select notes from public.race_setups where id=target) is distinct from 'Original fixture notes'
    or public.get_onlyfast_2027_setup_edit_state(target)->>'editable' is distinct from 'true' then
    raise exception 'Pro restoration did not retain setup contents and write access';
  end if;
end $restore$;

select set_config('request.jwt.claim.sub','610f0000-0000-4000-8000-000000000002',true),
   set_config('request.jwt.claims','{"sub":"610f0000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $submit$
declare tid constant uuid:='610f0000-0000-4000-8000-000000000020'; result jsonb; begin
  if not exists(select 1 from jsonb_array_elements(public.search_track_trace_tracks('synthetic legacy owned circuit',0,'mine')) item
    where item->>'id'='610f0000-0000-4000-8000-000000000030' and item->>'can_select'='true' and item->>'can_submit'='false') then
    raise exception 'Existing owned legacy circuit disappeared from the picker';
  end if;
  begin perform public.set_onlyfast_setup_archive('610f0000-0000-4000-8000-000000000010',true);
    raise exception 'Foreign setup archived';
  exception when insufficient_privilege then null; end;
  result:=public.onlyfast_track_trace_release_operation('save_track_trace_scan_details',jsonb_build_object(
    'p_scan_id',tid,
    'p_scan','{"track_name":"OnlyFast synthetic migration circuit","community_location":"Synthetic review location",
      "track_type":"dirt_oval","direction":"counterclockwise","area_key":"35_-118","facility_key":"onlyfast-synthetic-migration-010","center_lat":35,"center_lng":-118,
      "bbox":{},"corner_definitions":{"corners":[]},"track_length_meters":100,"notes":"Private fixture note","track_length":"1/4 mi",
      "outside_path":[{"lat":35,"lng":-118},{"lat":35.001,"lng":-118},{"lat":35.001,"lng":-117.999},{"lat":35,"lng":-117.999},{"lat":35,"lng":-118}],
      "inside_path":[{"lat":35.0001,"lng":-117.9999},{"lat":35.0009,"lng":-117.9999},{"lat":35.0009,"lng":-117.9991},{"lat":35.0001,"lng":-117.9991},{"lat":35.0001,"lng":-117.9999}],
      "start_finish_path":[{"lat":35,"lng":-118},{"lat":35.0001,"lng":-117.9999}]}'::jsonb,
    'p_sectors','{"sector_count":1,"lines":[]}'::jsonb));
  if result->>'saved' is distinct from 'true' then raise exception 'Private scan save failed: %',result; end if;
  result:=public.submit_track_trace_scan(tid,'fixture-main','Fixture Main','Synthetic review location');
  if result->>'status' is distinct from 'pending' then raise exception 'Community submission failed: %',result; end if;
  begin perform public.review_track_trace_scan(tid,'fake',true);
    raise exception 'Browser role was able to approve a community scan';
  exception when insufficient_privilege then null; end;
end $submit$;

reset role;
select set_config('request.jwt.claims','{"sub":"610f0000-0000-4000-8000-000000000002","role":"service_role"}',true);
set local role service_role;
do $moderate$
declare tid constant uuid:='610f0000-0000-4000-8000-000000000020'; fingerprint text; acknowledged uuid[]; result jsonb;
begin
  select q.fingerprint into fingerprint from onlyfast_private.community_track_submissions q where track_id=tid;
  select coalesce(array_agg((entry->>'id')::uuid),'{}') into acknowledged
    from jsonb_array_elements(onlyfast_private.community_duplicates(tid,'fixture-main')) entry;
  result:=public.review_track_trace_scan(tid,fingerprint,true,'Synthetic release verification',null,acknowledged);
  if result->>'status' is distinct from 'published' then raise exception 'Moderator could not publish'; end if;
end $moderate$;

reset role;
select set_config('request.jwt.claim.sub','610f0000-0000-4000-8000-000000000003',true),
   set_config('request.jwt.claims','{"sub":"610f0000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
do $browse$
declare tid constant uuid:='610f0000-0000-4000-8000-000000000020'; sid constant uuid:='610f0000-0000-4000-8000-000000000021';
  view jsonb; result jsonb;
begin
  select item into view from jsonb_array_elements(public.search_track_trace_tracks('synthetic migration circuit',0,'community')) item
    where item->>'id'=tid::text;
  if view is null or view->>'publication_status' is distinct from 'published' or (view ? 'notes') or (view ? 'user_id')
    or exists(select 1 from public.onlylaps_track_maps where id=tid) then
    raise exception 'Community projection failed privacy or visibility: %',view;
  end if;
  if exists(select 1 from jsonb_array_elements(public.search_track_trace_tracks('synthetic legacy owned circuit',0,'available')) item
    where item->>'id'='610f0000-0000-4000-8000-000000000030') then raise exception 'Unpublished legacy map leaked into the catalog'; end if;
  result:=public.onlyfast_track_trace_release_operation('create_track_trace_session',
    jsonb_build_object('p_session_id',sid,'p_name','Synthetic community run','p_track_map_id',tid));
  if result is distinct from to_jsonb(sid) then raise exception 'Could not select approved shared circuit: %',result; end if;
  result:=public.onlyfast_track_trace_release_operation('begin_track_trace_recording',jsonb_build_object(
    'p_session_id',sid,'p_recorder_id','610f0000-0000-4000-8000-000000000022','p_started_at',now()));
  if result#>>'{track,map,id}' is distinct from tid::text then raise exception 'Published circuit not attached to recorder'; end if;
  if public.get_track_trace_review_bundle(sid)#>>'{map,id}' is distinct from tid::text then
    raise exception 'Shared circuit did not survive into review';
  end if;
end $browse$;
reset role;
do $final$ begin
  if (select count(*) from onlyfast_private.billing2027_release_controls where enabled)<>1 then
    raise exception 'Durable controls changed';
  end if;
end $final$;
select 'archive/restore, downgrade class, private scan and moderated community recording passed' as verification;
rollback;
