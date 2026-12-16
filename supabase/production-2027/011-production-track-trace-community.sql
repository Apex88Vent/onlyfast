-- Port the existing moderated circuit catalog onto the private production recorder.
begin;
set local lock_timeout='5s';
select onlyfast_private.assert_billing2027_production();

alter table public.onlylaps_track_maps
  add column publication_status text not null default 'private' check(publication_status in('private','published')),
  add column map_source text not null default 'track_scan',
  add column scan_status text not null default 'scanned' check(scan_status in('scanned','unscanned')),
  add column community_layout_key text,
  add column community_layout_name text,
  add column community_location text,
  add column community_geometry_hash text;
-- No scan, version or geometry is rewritten in this schema migration.

create table onlyfast_private.community_track_submissions (
  track_id uuid primary key references public.onlylaps_track_maps(id) on delete cascade,
  submitted_by uuid not null references auth.users(id),
  status text not null check(status in('pending','published','rejected')),
  fingerprint text not null,
  layout_key text not null,
  layout_name text not null,
  location_name text not null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_note text,
  reviewed_by text,
  replaces_track_id uuid references public.onlylaps_track_maps(id)
);
alter table onlyfast_private.community_track_submissions enable row level security;
revoke all on onlyfast_private.community_track_submissions from public,anon,authenticated;
grant select on onlyfast_private.community_track_submissions to authenticated;
grant all on onlyfast_private.community_track_submissions to service_role;
create policy own_submission_status on onlyfast_private.community_track_submissions for select to authenticated
using(submitted_by=(select auth.uid()));
create index community_submission_queue on onlyfast_private.community_track_submissions(status,submitted_at);
create unique index community_active_layout on public.onlylaps_track_maps(facility_key,community_layout_key)
where publication_status='published' and is_active and facility_key is not null and community_layout_key is not null;
create unique index community_active_geometry on public.onlylaps_track_maps(community_geometry_hash)
where publication_status='published' and is_active and community_geometry_hash is not null;
create index community_catalog_browse on public.onlylaps_track_maps(track_name,id)
where publication_status='published' and is_active;

create function onlyfast_private.community_operator()
returns boolean language sql stable security invoker set search_path='' as $$
  select current_setting('role',true) in('service_role','postgres','supabase_admin')
    or (coalesce(current_setting('role',true),'none')='none' and session_user in('postgres','supabase_admin'));
$$;

create function onlyfast_private.community_2027_enabled()
returns boolean language sql stable security definer set search_path='' as $$
  select onlyfast_private.setup_policies_2027_enabled() and onlyfast_private.billing2027_feature_enabled('track_trace');
$$;

-- The existing table policies stay in place. A published circuit is exposed only
-- through the catalog and recording RPCs, with private notes and identities removed.
create function onlyfast_private.community_2027_map_data(p_map public.onlylaps_track_maps)
returns jsonb language sql stable set search_path='' as $$
  select case when p_map.user_id=auth.uid() then to_jsonb(p_map) else to_jsonb(p_map) -
    array['user_id','created_by','notes','description','gps_summary','geojson','revision_history',
      'representative_path_raw','representative_path_smoothed','automatic_start_finish_data',
      'manual_start_finish_data','community_geometry_hash'] end;
$$;

create function onlyfast_private.community_2027_selectable(p_map public.onlylaps_track_maps)
returns boolean language sql stable set search_path='' as $$
  select p_map.is_active and not p_map.is_open_route
    and p_map.source='onlyfast_track_trace_2027' and p_map.map_source='track_scan' and p_map.scan_status='scanned'
    and case when jsonb_typeof(p_map.start_finish_path)='array' then jsonb_array_length(p_map.start_finish_path)>=2 else false end
    and (p_map.user_id=auth.uid() or (p_map.publication_status='published' and onlyfast_private.community_2027_enabled()));
$$;

create function onlyfast_private.community_2027_publication_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare protected_fields constant text[]:=array['publication_status','community_layout_key','community_layout_name','community_location','community_geometry_hash'];
begin
  if onlyfast_private.community_operator() then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  if tg_table_name='onlylaps_track_maps' then
    if tg_op='INSERT' then
      if new.publication_status<>'private' or new.community_layout_key is not null
        or new.community_layout_name is not null or new.community_location is not null or new.community_geometry_hash is not null then
        raise exception 'COMMUNITY_REVIEWER_REQUIRED' using errcode='42501';
      end if;
    elsif old.publication_status='published'
      or (tg_op='UPDATE' and exists(select 1 from unnest(protected_fields) k
        where (to_jsonb(old)->k) is distinct from (to_jsonb(new)->k))) then
      raise exception 'PUBLISHED_CIRCUIT_IMMUTABLE' using errcode='42501';
    end if;
  elsif exists(select 1 from public.onlylaps_track_maps m where m.publication_status='published'
    and ((tg_op<>'INSERT' and m.id=old.track_id) or (tg_op<>'DELETE' and m.id=new.track_id))) then
    raise exception 'PUBLISHED_CIRCUIT_IMMUTABLE' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

create trigger aa_onlyfast_2027_community_guard before insert or update or delete on public.onlylaps_track_maps
  for each row execute function onlyfast_private.community_2027_publication_guard();
create trigger aa_onlyfast_2027_community_guard before insert or update or delete on public.onlylaps_track_sector_defaults
  for each row execute function onlyfast_private.community_2027_publication_guard();

create function onlyfast_private.community_fingerprint(p_track_id uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare m public.onlylaps_track_maps%rowtype; sectors jsonb;
begin
  select * into m from public.onlylaps_track_maps where id=p_track_id;
  if not found or (not onlyfast_private.community_operator() and (auth.uid() is null or m.user_id<>auth.uid())) then raise exception 'TRACK_NOT_FOUND' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(s)-'updated_at' order by s.id),'[]') into sectors from public.onlylaps_track_sector_defaults s where s.track_id=m.id;
  return encode(sha256(convert_to(jsonb_build_object('map',to_jsonb(m)-'updated_at','sectors',sectors)::text,'UTF8')),'hex');
end $$;
-- Ignore capture timestamps/accuracy and generated line IDs when checking
-- exact geometry duplicates. Stored source geometry itself is never normalized.
create function onlyfast_private.community_geometry_fingerprint(m jsonb,sectors jsonb)
returns text language sql immutable set search_path='' as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'outside',(select jsonb_agg(jsonb_build_array(p->'lat',p->'lng') order by n) from jsonb_array_elements(m->'outside_path') with ordinality x(p,n)),
    'inside',(select jsonb_agg(jsonb_build_array(p->'lat',p->'lng') order by n) from jsonb_array_elements(m->'inside_path') with ordinality x(p,n)),
    'start_finish',(select jsonb_agg(jsonb_build_array(p->'lat',p->'lng') order by n) from jsonb_array_elements(m->'start_finish_path') with ordinality x(p,n)),
    'direction',m->'direction',
    'sectors',(select coalesce(jsonb_agg(jsonb_build_object('sector_count',s->'sector_count','lines',
      (select jsonb_agg(jsonb_build_object('start',jsonb_build_array(coalesce(l->'start',l->'a')->'lat',coalesce(l->'start',l->'a')->'lng'),
        'end',jsonb_build_array(coalesce(l->'end',l->'b')->'lat',coalesce(l->'end',l->'b')->'lng'),
        'progress',l->'progress','sectorIndex',l->'sectorIndex','expectedDirection',l->'expectedDirection') order by n)
        from jsonb_array_elements(s->'lines') with ordinality x(l,n))) order by s->>'sector_count'),'[]'::jsonb) from jsonb_array_elements(sectors) s)
    )::text,'UTF8')),'hex');
$$;
create function onlyfast_private.community_duplicates(p_track_id uuid,p_layout_key text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.onlylaps_track_maps%rowtype; result jsonb;
begin
  if not onlyfast_private.community_operator() then perform onlyfast_private.require_2027_track_trace_write(); end if;
  select * into m from public.onlylaps_track_maps where id=p_track_id;
  if not found or (not onlyfast_private.community_operator() and m.user_id<>auth.uid()) then raise exception 'TRACK_NOT_FOUND' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') into result from (
    select x.id,x.track_name,x.community_layout_key,x.community_layout_name,x.community_location,x.version,
      round(onlyfast_private.release_2027_distance(jsonb_build_object('lat',m.center_lat,'lng',m.center_lng),jsonb_build_object('lat',x.center_lat,'lng',x.center_lng))) distance_m,
      (x.facility_key=m.facility_key and x.community_layout_key=p_layout_key) same_layout
    from public.onlylaps_track_maps x where x.id<>m.id and x.publication_status='published' and x.is_active and not x.is_open_route and x.map_source='track_scan'
      and (x.facility_key=m.facility_key or lower(x.track_name)=lower(m.track_name)
        or onlyfast_private.release_2027_distance(jsonb_build_object('lat',m.center_lat,'lng',m.center_lng),jsonb_build_object('lat',x.center_lat,'lng',x.center_lng))<=750)
  ) c;
  return result;
end $$;
create function public.find_track_trace_duplicates(p_track_id uuid,p_layout_key text)
returns jsonb language sql stable security invoker set search_path='' as $$ select onlyfast_private.community_duplicates(p_track_id,p_layout_key); $$;

create function onlyfast_private.community_submit(p_track_id uuid,p_layout_key text,p_layout_name text,p_location text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.onlylaps_track_maps%rowtype; errors jsonb; sectors jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  perform onlyfast_private.require_2027_track_trace_write();
  if p_layout_key is null or p_layout_key !~ '^[a-z0-9][a-z0-9-]{0,63}$' or length(btrim(coalesce(p_layout_name,''))) not between 2 and 80
    or length(btrim(coalesce(p_location,''))) not between 3 and 120 or (p_layout_name||p_location) ~ '[[:cntrl:]<>]' then raise exception 'LAYOUT_AND_LOCATION_REQUIRED'; end if;
  select * into m from public.onlylaps_track_maps where id=p_track_id and user_id=auth.uid() for update;
  if not found or m.source<>'onlyfast_track_trace_2027' then raise exception 'TRACK_NOT_FOUND' using errcode='42501'; end if;
  if m.publication_status='published' then raise exception 'ALREADY_PUBLISHED'; end if;
  select coalesce(jsonb_agg(to_jsonb(s)),'[]') into sectors from public.onlylaps_track_sector_defaults s where s.track_id=m.id;
  errors:=onlyfast_private.release_2027_scan_errors(to_jsonb(m)||jsonb_build_object('source','track_scan'),sectors);
  if errors<>'[]' then return jsonb_build_object('status','invalid','errors',errors); end if;
  if coalesce(btrim(m.facility_key),'')='' then return jsonb_build_object('status','invalid','errors','["Saved scan facility identity is required before submission"]'::jsonb); end if;
  insert into onlyfast_private.community_track_submissions(track_id,submitted_by,status,fingerprint,layout_key,layout_name,location_name)
    values(m.id,auth.uid(),'pending',onlyfast_private.community_fingerprint(m.id),p_layout_key,btrim(p_layout_name),btrim(p_location))
    on conflict(track_id) do update set status='pending',fingerprint=excluded.fingerprint,layout_key=excluded.layout_key,layout_name=excluded.layout_name,
      location_name=excluded.location_name,submitted_at=now(),reviewed_at=null,review_note=null,reviewed_by=null,replaces_track_id=null;
  return jsonb_build_object('status','pending','duplicates',onlyfast_private.community_duplicates(m.id,p_layout_key));
end $$;
create function public.submit_track_trace_scan(p_track_id uuid,p_layout_key text,p_layout_name text,p_location text)
returns jsonb language sql security invoker set search_path='' as $$ select onlyfast_private.community_submit(p_track_id,p_layout_key,p_layout_name,p_location); $$;

-- Server/operator-only moderation. No browser role can call this function or
-- write the review queue. Existing maps are published in place, never cloned.
create function public.review_track_trace_scan(p_track_id uuid,p_fingerprint text,p_approve boolean,p_note text default '',p_replace_id uuid default null,p_acknowledged_duplicates uuid[] default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q onlyfast_private.community_track_submissions%rowtype; m public.onlylaps_track_maps%rowtype; previous public.onlylaps_track_maps%rowtype;
  errors jsonb; sectors jsonb; duplicates jsonb; expected_ids uuid[]; supplied_ids uuid[]; geometry_hash text;
begin
  if not onlyfast_private.community_operator() then raise exception 'REVIEWER_REQUIRED' using errcode='42501'; end if;
  if not onlyfast_private.community_2027_enabled() then raise exception 'Community publishing is held' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('onlylaps:community-publication',0));
  select * into m from public.onlylaps_track_maps where id=p_track_id for update;
  select * into q from onlyfast_private.community_track_submissions where track_id=p_track_id for update;
  if not found or q.fingerprint is distinct from p_fingerprint then raise exception 'SUBMISSION_CHANGED'; end if;
  if q.status='published' and p_approve and m.publication_status='published' then return jsonb_build_object('status','published','track_id',m.id); end if;
  if q.status<>'pending' or m.publication_status<>'private' then raise exception 'SUBMISSION_NOT_PENDING'; end if;
  if not coalesce(p_approve,false) then
    if length(btrim(coalesce(p_note,''))) not between 3 and 1000 then raise exception 'REVIEW_REASON_REQUIRED'; end if;
    update onlyfast_private.community_track_submissions set status='rejected',review_note=p_note,reviewed_at=now(),reviewed_by=current_user where track_id=m.id;
    return jsonb_build_object('status','rejected');
  end if;
  if onlyfast_private.community_fingerprint(m.id) is distinct from q.fingerprint then raise exception 'SCAN_CHANGED_RESUBMIT_REQUIRED'; end if;
  select coalesce(jsonb_agg(to_jsonb(s)),'[]') into sectors from public.onlylaps_track_sector_defaults s where s.track_id=m.id;
  errors:=onlyfast_private.release_2027_scan_errors(to_jsonb(m)||jsonb_build_object('source','track_scan'),sectors);
  if errors<>'[]' then raise exception 'INVALID_CIRCUIT_GEOMETRY: %',errors; end if;
  duplicates:=onlyfast_private.community_duplicates(m.id,q.layout_key);
  select coalesce(array_agg((x->>'id')::uuid order by (x->>'id')::uuid),'{}') into expected_ids from jsonb_array_elements(duplicates) x;
  select coalesce(array_agg(distinct x order by x),'{}') into supplied_ids from unnest(p_acknowledged_duplicates) x;
  if expected_ids is distinct from supplied_ids then raise exception 'DUPLICATE_REVIEW_REQUIRED'; end if;
  if p_replace_id is not null then
    select * into previous from public.onlylaps_track_maps where id=p_replace_id and publication_status='published' and is_active for update;
    if not found or previous.facility_key is distinct from m.facility_key or previous.community_layout_key is distinct from q.layout_key then raise exception 'INVALID_REPLACEMENT_LAYOUT'; end if;
  end if;
  if exists(select 1 from public.onlylaps_track_maps x where x.id<>m.id and x.is_active and x.publication_status='published'
      and x.facility_key=m.facility_key and x.community_layout_key=q.layout_key and x.id is distinct from p_replace_id) then raise exception 'DUPLICATE_PUBLISHED_LAYOUT'; end if;
  geometry_hash:=onlyfast_private.community_geometry_fingerprint(to_jsonb(m),sectors);
  if exists(select 1 from public.onlylaps_track_maps x where x.id<>m.id and x.is_active and x.publication_status='published' and x.community_geometry_hash=geometry_hash and x.id is distinct from p_replace_id) then raise exception 'DUPLICATE_PUBLISHED_GEOMETRY'; end if;
  if p_replace_id is not null then update public.onlylaps_track_maps set is_active=false where id=p_replace_id; end if;
  update public.onlylaps_track_maps set publication_status='published',community_layout_key=q.layout_key,community_layout_name=q.layout_name,
    community_location=q.location_name,community_geometry_hash=geometry_hash,is_active=true,
    supersedes_track_map_id=coalesce(p_replace_id,supersedes_track_map_id),version=case when p_replace_id is null then version else greatest(version,previous.version+1) end where id=m.id;
  update onlyfast_private.community_track_submissions set status='published',review_note=left(p_note,1000),reviewed_at=now(),reviewed_by=current_user,replaces_track_id=p_replace_id where track_id=m.id;
  return jsonb_build_object('status','published','track_id',m.id,'replaces_track_id',p_replace_id);
end $$;

create function onlyfast_private.search_community_2027(p_search text,p_offset integer,p_scope text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform onlyfast_private.require_2027_track_trace_write();
  if p_offset is null or p_offset<0 or p_offset>100000 or length(coalesce(p_search,''))>100
    or p_scope is null or p_scope not in ('available','community','mine') then
    raise exception 'INVALID_CATALOG_QUERY' using errcode='22023';
  end if;
  return coalesce((select jsonb_agg(t.data order by t.sort_name,t.id) from (
    select m.id,lower(m.track_name) sort_name,onlyfast_private.community_2027_map_data(m)||jsonb_build_object(
      'is_owner',m.user_id=auth.uid(),'can_select',onlyfast_private.community_2027_selectable(m),
      'community_location',coalesce(m.community_location,case when m.user_id=auth.uid() then m.description end),
      'sector_defaults',coalesce((select jsonb_agg(jsonb_build_object('version',d.version,'sector_count',d.sector_count,'lines',d.lines))
        from public.onlylaps_track_sector_defaults d where d.track_id=m.id),'[]'),
      'user_sectors',coalesce((select jsonb_agg(jsonb_build_object('version',u.version,'sector_count',u.sector_count,'lines',u.lines))
        from public.onlylaps_user_track_sectors u where u.track_id=m.id and u.user_id=auth.uid()),'[]'),
      'submission',(select jsonb_build_object('status',q.status,'review_note',q.review_note)
        from onlyfast_private.community_track_submissions q where q.track_id=m.id and q.submitted_by=auth.uid())) data
    from public.onlylaps_track_maps m
    where m.source='onlyfast_track_trace_2027' and m.is_active and not m.is_open_route
      and (m.user_id=auth.uid() or m.publication_status='published' and onlyfast_private.community_2027_enabled())
      and (p_scope='available' or p_scope='mine' and m.user_id=auth.uid()
        or p_scope='community' and m.publication_status='published')
      and strpos(lower(concat_ws(' ',m.track_name,m.facility_name,m.area_key,m.community_layout_name,m.community_location,
        case when m.user_id=auth.uid() then m.description end)),lower(btrim(coalesce(p_search,''))))>0
    order by lower(m.track_name),m.id limit 50 offset p_offset
  ) t),'[]');
end;
$$;
create or replace function public.search_track_trace_tracks(p_search text default '',p_offset integer default 0,p_scope text default 'available')
returns jsonb language sql stable security invoker set search_path='' as $$
  select onlyfast_private.search_community_2027(p_search,p_offset,p_scope);
$$;

create function onlyfast_private.get_community_2027_map(p_id uuid,p_session_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  select onlyfast_private.community_2027_map_data(m)||jsonb_build_object('is_owner',m.user_id=auth.uid(),
    'sector_defaults',coalesce((select jsonb_agg(jsonb_build_object('version',d.version,'sector_count',d.sector_count,'lines',d.lines))
      from public.onlylaps_track_sector_defaults d where d.track_id=m.id),'[]'),
    'user_sectors',coalesce((select jsonb_agg(jsonb_build_object('version',u.version,'sector_count',u.sector_count,'lines',u.lines))
      from public.onlylaps_user_track_sectors u where u.track_id=m.id and u.user_id=auth.uid()),'[]')) into result
  from public.onlylaps_track_maps m where m.id=p_id and m.source='onlyfast_track_trace_2027' and not m.is_open_route
    and (m.user_id=auth.uid() or m.publication_status='published' and (
      (p_session_id is null and public.get_track_trace_permission()->>'can_modify'='true' and onlyfast_private.community_2027_selectable(m))
      or (p_session_id is not null and exists(select 1 from public.onlylaps_timing_sessions s
        where s.id=p_session_id and s.track_map_id=m.id and s.user_id=auth.uid()
          and s.device_info->>'onlyfast_origin'='track_trace_2027'))));
  return result;
end;
$$;
create or replace function public.get_track_trace_edit_map(p_track_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  result:=onlyfast_private.get_community_2027_map(p_track_id);
  if result is null then raise exception 'CIRCUIT_UNAVAILABLE' using errcode='42501'; end if;
  return result;
end;
$$;

do $patch$
declare body text;
begin
  body:=pg_get_functiondef('onlyfast_private.track_trace_2027(uuid,text,jsonb)'::regprocedure);
  if position('m.id = map_id and m.user_id = uid' in body)=0 then raise exception 'Track recorder source changed'; end if;
  body:=replace(body,'m.id = map_id and m.user_id = uid',
    'm.id = map_id and (m.user_id=uid or m.publication_status=''published'' and onlyfast_private.community_2027_selectable(m))');
  execute body;

  body:=pg_get_functiondef('onlyfast_private.begin_track_trace_recording(uuid,uuid,timestamptz)'::regprocedure);
  if position('t.id=s.track_map_id and t.user_id=auth.uid()' in body)=0
    or position('d.track_id=s.track_map_id and d.owner_id=auth.uid()' in body)=0 then raise exception 'Track start source changed'; end if;
  body:=replace(body,'select to_jsonb(t) into m from public.onlylaps_track_maps t where t.id=s.track_map_id and t.user_id=auth.uid()',
    'select onlyfast_private.community_2027_map_data(t) into m from public.onlylaps_track_maps t where t.id=s.track_map_id
      and (t.user_id=auth.uid() or t.publication_status=''published'' and onlyfast_private.community_2027_enabled())');
  body:=replace(body,'d.track_id=s.track_map_id and d.owner_id=auth.uid()','d.track_id=s.track_map_id');
  execute body;

  body:=pg_get_functiondef('onlyfast_private.save_track_trace_scan(uuid,jsonb,jsonb)'::regprocedure);
  if position('corner_detection_version,direction,track_length_meters' in body)=0 or
    position('(p_scan->>''track_length_meters'')::numeric' in body)=0 then raise exception 'Private scan source changed'; end if;
  body:=replace(body,'corner_detection_version,direction,track_length_meters',
    'corner_detection_version,direction,track_length_meters,notes,track_length');
  body:=replace(body,'(p_scan->>''track_length_meters'')::numeric',
    '(p_scan->>''track_length_meters'')::numeric,nullif(left(p_scan->>''notes'',2000),''''),nullif(left(p_scan->>''track_length'',80),'''')');
  execute body;

  body:=pg_get_functiondef('public.get_track_trace_review_bundle(uuid)'::regprocedure);
  if position('from public.onlylaps_track_maps t where t.id=(context->''session''->>''track_map_id'')::uuid;' in body)=0
    or position('union all select d.sector_count' in body)=0 then raise exception 'Track review source changed'; end if;
  body:=replace(body,'from public.onlylaps_track_maps t where t.id=(context->''session''->>''track_map_id'')::uuid;',
    'from public.onlylaps_track_maps t where t.id=(context->''session''->>''track_map_id'')::uuid;
    if m is null then
      m:=onlyfast_private.get_community_2027_map((context->''session''->>''track_map_id'')::uuid,p_session_id);
    end if;');
  body:=replace(body,'from public.onlylaps_track_sector_defaults d
      where d.track_id=(context->''session''->>''track_map_id'')::uuid',
    'from public.onlylaps_track_sector_defaults d where d.track_id=(context->''session''->>''track_map_id'')::uuid
    union all select (a->>''sector_count'')::integer,(a->>''version'')::integer,a->''lines'',''track_default'',2
      from jsonb_array_elements(coalesce(m->''sector_defaults'',''[]'')) a');
  execute body;

  body:=pg_get_functiondef('onlyfast_private.update_track_trace_private_map_release(uuid,integer,jsonb)'::regprocedure);
  if position('m.source is distinct from ''onlyfast_track_trace_2027''' in body)=0 then raise exception 'Track editor source changed'; end if;
  execute replace(body,'m.source is distinct from ''onlyfast_track_trace_2027''',
    'm.source is distinct from ''onlyfast_track_trace_2027'' or m.publication_status<>''private''');

  body:=pg_get_functiondef('public.onlylaps_track_revision_on_update()'::regprocedure);
  if position('new.version := coalesce(old.version, 1) + 1;' in body)=0 then raise exception 'Track revision source changed'; end if;
  execute replace(body,'new.version := coalesce(old.version, 1) + 1;',
    'new.version := case when new.source=''onlyfast_track_trace_2027'' and new.publication_status=''published''
      then greatest(new.version,coalesce(old.version,1)+1) else coalesce(old.version,1)+1 end;');
end;
$patch$;

-- Published circuits use a personal sector override even for the publisher.
create or replace function onlyfast_private.save_track_trace_sector_layout_release(
  p_track_id uuid,p_expected_version integer,p_sector_count integer,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.onlylaps_track_maps; canonical boolean; current_version integer; errors jsonb; line jsonb; last_progress numeric:=0;
begin
  perform onlyfast_private.require_2027_track_trace_write();
  select * into m from public.onlylaps_track_maps where id=p_track_id for update;
  if not found or not coalesce(onlyfast_private.community_2027_selectable(m),false) then
    raise exception 'CIRCUIT_UNAVAILABLE' using errcode='42501';
  end if;
  canonical:=m.user_id=auth.uid() and m.publication_status='private';
  if canonical then select version into current_version from public.onlylaps_track_sector_defaults where track_id=m.id;
  else select version into current_version from public.onlylaps_user_track_sectors where track_id=m.id and user_id=auth.uid(); end if;
  if coalesce(current_version,0) is distinct from p_expected_version then raise exception 'SECTOR_VERSION_CHANGED'; end if;
  errors:=onlyfast_private.release_2027_scan_errors(to_jsonb(m)||jsonb_build_object('source','track_scan'),
    jsonb_build_array(jsonb_build_object('sector_count',p_sector_count,'lines',p_lines)));
  if jsonb_array_length(errors)>0 then raise exception 'INVALID_SECTOR_LAYOUT: %',errors; end if;
  for line in select * from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(line->'progress') is distinct from 'number' or (line->>'progress')::numeric<=last_progress
      or (line->>'progress')::numeric>0.96 or (line->>'progress')::numeric-last_progress<0.04 then raise exception 'INVALID_SECTOR_ORDER'; end if;
    last_progress:=(line->>'progress')::numeric;
  end loop;
  if canonical then
    insert into public.onlylaps_track_sector_defaults(track_id,owner_id,sector_count,version,lines)
    values(m.id,auth.uid(),p_sector_count,coalesce(current_version,0)+1,p_lines)
    on conflict(track_id) do update set sector_count=excluded.sector_count,version=excluded.version,lines=excluded.lines;
  else
    insert into public.onlylaps_user_track_sectors(track_id,user_id,sector_count,version,lines)
    values(m.id,auth.uid(),p_sector_count,coalesce(current_version,0)+1,p_lines)
    on conflict(track_id,user_id) do update set sector_count=excluded.sector_count,version=excluded.version,lines=excluded.lines;
  end if;
  return public.get_track_trace_edit_map(m.id);
end;
$$;

revoke all on function onlyfast_private.community_2027_enabled(),onlyfast_private.community_2027_map_data(public.onlylaps_track_maps),
  onlyfast_private.community_2027_selectable(public.onlylaps_track_maps),onlyfast_private.community_2027_publication_guard(),
  onlyfast_private.community_operator(),onlyfast_private.community_fingerprint(uuid),onlyfast_private.community_geometry_fingerprint(jsonb,jsonb),
  onlyfast_private.community_duplicates(uuid,text),onlyfast_private.community_submit(uuid,text,text,text),
  onlyfast_private.search_community_2027(text,integer,text),onlyfast_private.get_community_2027_map(uuid,uuid),
  public.find_track_trace_duplicates(uuid,text),public.submit_track_trace_scan(uuid,text,text,text),
  public.review_track_trace_scan(uuid,text,boolean,text,uuid,uuid[]) from public,anon,authenticated;
grant execute on function onlyfast_private.community_duplicates(uuid,text),onlyfast_private.community_submit(uuid,text,text,text),
  onlyfast_private.search_community_2027(text,integer,text),onlyfast_private.get_community_2027_map(uuid,uuid),
  public.find_track_trace_duplicates(uuid,text),public.submit_track_trace_scan(uuid,text,text,text) to authenticated;
grant usage on schema onlyfast_private to service_role;
grant execute on function onlyfast_private.community_operator(),onlyfast_private.community_2027_enabled(),
  onlyfast_private.community_fingerprint(uuid),onlyfast_private.community_geometry_fingerprint(jsonb,jsonb),
  onlyfast_private.community_duplicates(uuid,text),onlyfast_private.release_2027_scan_errors(jsonb,jsonb),
  onlyfast_private.release_2027_point_valid(jsonb),onlyfast_private.release_2027_distance(jsonb,jsonb),
  public.review_track_trace_scan(uuid,text,boolean,text,uuid,uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
