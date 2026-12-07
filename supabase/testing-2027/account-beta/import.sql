-- Owner-approved administrative snapshot import. Testing only. No client import API.
-- Existing maintenance triggers preserve historical timestamps for operator imports.
do $$ begin
 if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then raise exception 'TESTING_PROJECT_REQUIRED'; end if;
end $$;
create or replace function onlyfast_private.account_beta_import_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid()='05d41970-fc36-406a-a5ca-8ff92fd3ed8f' and exists(select 1 from onlyfast_private.account_beta_owner where user_id=auth.uid() and enabled and expires_at>now());
$$;
revoke all on function onlyfast_private.account_beta_import_allowed() from public,anon;
grant execute on function onlyfast_private.account_beta_import_allowed() to authenticated;
create table if not exists onlyfast_private.account_beta_import_ledger (
 user_id uuid not null references auth.users(id), table_name text not null, row_id text not null,
 source_hash text not null, target_hash text not null, copied_at timestamptz not null default now(),
 primary key(user_id,table_name,row_id)
);
alter table onlyfast_private.account_beta_import_ledger enable row level security;
revoke all on onlyfast_private.account_beta_import_ledger from public,anon,authenticated;
grant usage on schema onlyfast_private to authenticated;
grant select,insert on onlyfast_private.account_beta_import_ledger to authenticated;
drop policy if exists owner_beta_import on onlyfast_private.account_beta_import_ledger;
create policy owner_beta_import on onlyfast_private.account_beta_import_ledger for all to authenticated
 using(user_id=(select auth.uid()) and onlyfast_private.account_beta_import_allowed())
 with check(user_id=(select auth.uid()) and onlyfast_private.account_beta_import_allowed());
drop function if exists public.import_account_beta_snapshot(jsonb);
revoke all on onlyfast_private.account_beta_import_ledger from authenticated;
create or replace function onlyfast_private.import_account_beta_snapshot(p_snapshot jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 t text; r jsonb; owner_column text; row_key text; columns_sql text; values_sql text; v_schema text;
 v_owner constant uuid:='05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
 previous onlyfast_private.account_beta_import_ledger; existing_hash text; inserted jsonb;
 copied integer:=0; skipped integer:=0; counts jsonb:='{}';
 tables text[]:=array['setup_weekends','race_schedule','race_setups','onlylaps_track_maps','onlylaps_track_sector_defaults','onlylaps_my_tracks','onlylaps_timing_sessions','onlylaps_lap_times','onlylaps_lap_sector_times','onlylaps_telemetry_samples','onlylaps_session_analysis','onlyfast_onlylaps_session_links','onlylaps_user_track_sectors','onlylaps_sensor_calibrations'];
begin
 if current_user<>'postgres' or auth.uid() is not null or p_snapshot->>'ownerId' is distinct from v_owner::text
 or p_snapshot->>'sourceProject' is distinct from 'thpyjvwtfvfxiufchrxn' or p_snapshot->>'targetProject' is distinct from 'mfzajhnfonrfuiwxgvhe' then raise exception 'OWNER_IMPORT_DENIED'; end if;
 if not exists(select 1 from onlyfast_private.account_beta_owner where user_id=v_owner and enabled and expires_at>now()) then raise exception 'OWNER_IMPORT_DISABLED'; end if;
 perform pg_advisory_xact_lock(hashtextextended('account-beta-import:'||v_owner::text,0));
 -- Only derived revision invalidation is suspended inside this operator transaction.
 -- RLS and ownership, publication and subscription guards remain installed.
 alter table public.onlylaps_track_sector_defaults disable trigger onlylaps_sector_track_revision;
 alter table public.onlylaps_user_track_sectors disable trigger onlylaps_sector_track_revision;
 if exists(select 1 from jsonb_object_keys(p_snapshot->'tables') k where not k=any(tables)) then raise exception 'TABLE_NOT_ALLOWED'; end if;
 foreach t in array tables loop
  copied:=0; skipped:=0;
  v_schema:=case when t='setup_weekends' then 'onlyfast_private' else 'public' end;
  if jsonb_typeof(p_snapshot->'tables'->t) is distinct from 'array' then raise exception 'TABLE_ARRAY_REQUIRED: %',t; end if;
  owner_column:=case when t='onlylaps_track_sector_defaults' then 'owner_id' else 'user_id' end;
  for r in select value from jsonb_array_elements(p_snapshot->'tables'->t)
   order by (value->>'supersedes_track_map_id') is not null,value->>'created_at',value->>'id' loop
   if r->>owner_column is distinct from v_owner::text or r->>'id' is null then raise exception 'ROW_OWNERSHIP_DENIED: %',t; end if;
   if t='onlylaps_track_maps' and (coalesce((r->>'is_open_route')::boolean,true) or coalesce(lower(r->>'track_type'),'') in ('gumball','public_road','open_route') or (r->>'created_by' is not null and r->>'created_by'<>v_owner::text)) then raise exception 'NON_CIRCUIT_MAP_DENIED'; end if;
   if t='onlylaps_timing_sessions' and coalesce(r->>'session_type','') not in ('practice','qualifying','race','circuit','timed_laps') then raise exception 'NON_CIRCUIT_SESSION_DENIED'; end if;
   if exists(select 1 from jsonb_object_keys(r) k where not exists(select 1 from information_schema.columns c where c.table_schema=v_schema and c.table_name=t and c.column_name=k and c.is_generated='NEVER')) then raise exception 'SOURCE_SCHEMA_MISMATCH: %',t; end if;
   row_key:=r->>'id';
   select * into previous from onlyfast_private.account_beta_import_ledger where user_id=v_owner and table_name=t and row_id=row_key;
   execute format('select md5(to_jsonb(x)::text) from %I.%I x where id::text=$1',v_schema,t) into existing_hash using row_key;
   if previous.row_id is not null then
    if previous.source_hash<>md5(r::text) or existing_hash is distinct from previous.target_hash then raise exception 'IMPORT_CONFLICT: %/%',t,row_key; end if;
    skipped:=skipped+1; continue;
   end if;
   if existing_hash is not null then raise exception 'UNTRACKED_ID_COLLISION: %/%',t,row_key; end if;
   select string_agg(format('%I',k),',' order by k), string_agg(format('x.%I',k),',' order by k)
   into columns_sql,values_sql from jsonb_object_keys(r) k;
   execute format('insert into %I.%I as target (%s) overriding system value select %s from jsonb_populate_record(null::%I.%I,$1) x returning to_jsonb(target)',v_schema,t,columns_sql,values_sql,v_schema,t) into inserted using r;
   if (select jsonb_object_agg(k,inserted->k) from jsonb_object_keys(r) k) is distinct from r then raise exception 'SOURCE_VALUES_CHANGED: %/%',t,row_key; end if;
   insert into onlyfast_private.account_beta_import_ledger(user_id,table_name,row_id,source_hash,target_hash) values(v_owner,t,row_key,md5(r::text),md5(inserted::text));
   copied:=copied+1;
  end loop;
  counts:=counts||jsonb_build_object(t,jsonb_build_object('copied',copied,'skipped',skipped));
 end loop;
 alter table public.onlylaps_track_sector_defaults enable trigger onlylaps_sector_track_revision;
 alter table public.onlylaps_user_track_sectors enable trigger onlylaps_sector_track_revision;
 return counts;
end $$;
revoke all on function onlyfast_private.import_account_beta_snapshot(jsonb) from public,anon,authenticated,service_role;
