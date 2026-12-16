-- Reuse the reviewed Track Trace editor validation for owned production circuits.
-- The previous production dispatcher and private recorder write guard remain intact.
begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

create function onlyfast_private.release_2027_point_valid(p jsonb)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(p->'lat')='number' and jsonb_typeof(p->'lng')='number'
    and (p->>'lat')::numeric between -90 and 90 and (p->>'lng')::numeric between -180 and 180,false);
$$;
create function onlyfast_private.release_2027_distance(a jsonb,b jsonb)
returns double precision language sql immutable set search_path='' as $$
  select 6371000*2*asin(sqrt(least(1.0,
    power(sin(radians((b->>'lat')::double precision-(a->>'lat')::double precision)/2),2)
    +cos(radians((a->>'lat')::double precision))*cos(radians((b->>'lat')::double precision))
    *power(sin(radians((b->>'lng')::double precision-(a->>'lng')::double precision)/2),2))));
$$;
create function onlyfast_private.release_2027_scan_errors(m jsonb,sectors jsonb default '[]')
returns jsonb language plpgsql immutable set search_path='' as $$
declare errors jsonb:='[]'; path jsonb; label text; p jsonb; s jsonb; line jsonb; unique_points integer;
begin
  if coalesce(btrim(m->>'track_name'),'')='' then errors:=errors||'"Track name is required"'::jsonb; end if;
  if coalesce(m->>'track_type','') not in('dirt_oval','pavement_oval','road_course')
    or coalesce((m->>'is_open_route')::boolean,true)
    or coalesce(m->>'source','')<>'track_scan' or coalesce(m->>'map_source','track_scan')<>'track_scan'
    or coalesce(m->>'scan_status','scanned')<>'scanned' then errors:=errors||'"A scanned circuit is required; routes and generated maps are excluded"'::jsonb; end if;
  if not onlyfast_private.release_2027_point_valid(jsonb_build_object('lat',m->'center_lat','lng',m->'center_lng'))
    or coalesce(btrim(m->>'area_key'),'')='' then errors:=errors||'"Valid circuit location metadata is required"'::jsonb; end if;
  foreach label in array array['outside_path','inside_path','start_finish_path'] loop
    path:=m->label;
    if jsonb_typeof(path) is distinct from 'array' then errors:=errors||to_jsonb(label||' must be an array'); continue; end if;
    if jsonb_array_length(path)>10000 then errors:=errors||to_jsonb(label||' exceeds the review size limit'); continue; end if;
    if exists(select 1 from jsonb_array_elements(path) x where not onlyfast_private.release_2027_point_valid(x)) then
      errors:=errors||to_jsonb(label||' contains invalid GPS coordinates'); continue;
    end if;
    select count(distinct jsonb_build_array(x->'lat',x->'lng')) into unique_points from jsonb_array_elements(path) x;
    if unique_points<(case when label='start_finish_path' then 2 else 3 end) then errors:=errors||to_jsonb(label||' has too few distinct points'); continue; end if;
    if label<>'start_finish_path' and onlyfast_private.release_2027_distance(path->0,path->(jsonb_array_length(path)-1))>50 then
      errors:=errors||to_jsonb(label||' is not a closed circuit boundary (ends more than 50 m apart)');
    end if;
    if label<>'start_finish_path' and (select abs(sum((x.p->>'lng')::numeric*(path->((x.n::integer)%jsonb_array_length(path))->>'lat')::numeric
      -(path->((x.n::integer)%jsonb_array_length(path))->>'lng')::numeric*(x.p->>'lat')::numeric))/2 from jsonb_array_elements(path) with ordinality x(p,n))<0.0000000001 then
      errors:=errors||to_jsonb(label||' has no usable enclosed circuit area');
    end if;
    if exists(select 1 from jsonb_array_elements(path) x where onlyfast_private.release_2027_distance(x,jsonb_build_object('lat',m->'center_lat','lng',m->'center_lng'))>25000) then
      errors:=errors||to_jsonb(label||' is inconsistent with the circuit location');
    end if;
  end loop;
  if jsonb_typeof(sectors) is distinct from 'array' then errors:=errors||'"Invalid sector definitions"'::jsonb;
  else for s in select * from jsonb_array_elements(sectors) loop
    if coalesce((s->>'sector_count')::integer,0) not between 1 and 5 or jsonb_typeof(s->'lines') is distinct from 'array' then
      errors:=errors||'"Invalid sector count or lines"'::jsonb; continue;
    end if;
    if jsonb_array_length(s->'lines')<>(s->>'sector_count')::integer-1 then errors:=errors||'"Sector lines do not match the sector count"'::jsonb; end if;
    for line in select * from jsonb_array_elements(s->'lines') loop
      -- OnlyLaps sector lines use start/end; retain compatible a/b legacy lines.
      if not onlyfast_private.release_2027_point_valid(coalesce(line->'start',line->'a')) or not onlyfast_private.release_2027_point_valid(coalesce(line->'end',line->'b')) then errors:=errors||'"Invalid sector line coordinates"'::jsonb; end if;
    end loop;
  end loop; end if;
  return errors;
exception when invalid_text_representation or numeric_value_out_of_range then return '["Invalid coordinate or sector metadata"]'::jsonb;
end $$;

create function onlyfast_private.require_2027_track_trace_write()
returns void language plpgsql stable security invoker set search_path='' as $$
begin
  if auth.uid() is null or public.get_track_trace_permission()->>'can_modify' is distinct from 'true' then
    raise exception 'Track Trace editing unavailable' using errcode='42501';
  end if;
end;
$$;

create function public.get_track_trace_edit_map(p_track_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare m jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  select to_jsonb(t) || jsonb_build_object('is_owner',true,'publication_status','private',
    'sector_defaults',coalesce((select jsonb_agg(to_jsonb(d)) from public.onlylaps_track_sector_defaults d where d.track_id=t.id),'[]'),
    'user_sectors',coalesce((select jsonb_agg(to_jsonb(u)) from public.onlylaps_user_track_sectors u where u.track_id=t.id and u.user_id=auth.uid()),'[]'))
    into m from public.onlylaps_track_maps t
    where t.id=p_track_id and t.user_id=auth.uid() and t.source='onlyfast_track_trace_2027' and not t.is_open_route;
  if m is null then raise exception 'CIRCUIT_UNAVAILABLE' using errcode='42501'; end if;
  return m;
end;
$$;

create function onlyfast_private.update_track_trace_private_map_release(p_track_id uuid,p_expected_version integer,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.onlylaps_track_maps; merged jsonb; errors jsonb; x jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_write();
  select * into m from public.onlylaps_track_maps where id=p_track_id and user_id=auth.uid() and not is_open_route for update;
  if not found or m.source is distinct from 'onlyfast_track_trace_2027' then raise exception 'PRIVATE_TRACK_OWNER_REQUIRED'; end if;
  if m.version is distinct from p_expected_version then raise exception 'TRACK_VERSION_CHANGED'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or pg_column_size(p_changes)>2000000 or exists(select 1 from jsonb_object_keys(p_changes) k where k not in
    ('corner_definitions','corner_detection_version')) then raise exception 'INVALID_PRIVATE_TRACK_PATCH'; end if;
  merged:=to_jsonb(m)||p_changes;
  errors:=onlyfast_private.release_2027_scan_errors(merged || jsonb_build_object('source','track_scan'),coalesce((select jsonb_agg(to_jsonb(d)) from public.onlylaps_track_sector_defaults d where d.track_id=m.id),'[]'));
  if jsonb_array_length(errors)>0 then raise exception 'INVALID_CIRCUIT_GEOMETRY: %',errors; end if;
  if p_changes ? 'corner_definitions' and p_changes->'corner_definitions'<>'null'::jsonb then
    if jsonb_typeof(p_changes->'corner_definitions'->'corners') is distinct from 'array' or jsonb_array_length(p_changes->'corner_definitions'->'corners')>40 then raise exception 'INVALID_CORNER_DEFINITIONS'; end if;
    for x in select * from jsonb_array_elements(p_changes->'corner_definitions'->'corners') loop
      if not onlyfast_private.release_2027_point_valid(x->'apex') or ((x->>'startProgress')::numeric>=0 and (x->>'endProgress')::numeric<=1 and (x->>'startProgress')::numeric<(x->>'apexProgress')::numeric and (x->>'apexProgress')::numeric<(x->>'endProgress')::numeric) is not true then raise exception 'INVALID_CORNER_DEFINITION'; end if;
    end loop;
  end if;
  update public.onlylaps_track_maps set
    corner_definitions=case when p_changes?'corner_definitions' then p_changes->'corner_definitions' else corner_definitions end,
    corner_detection_version=case when p_changes?'corner_detection_version' then p_changes->>'corner_detection_version' else corner_detection_version end
    where id=m.id;
  return public.get_track_trace_edit_map(m.id);
end $$;
create function onlyfast_private.save_track_trace_sector_layout_release(p_track_id uuid,p_expected_version integer,p_sector_count integer,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.onlylaps_track_maps; current_version integer; errors jsonb; line jsonb; last_progress numeric:=0;
begin
  perform onlyfast_private.require_2027_track_trace_write();
  select * into m from public.onlylaps_track_maps
    where id=p_track_id and user_id=auth.uid() and source='onlyfast_track_trace_2027' and not is_open_route for update;
  if not found then raise exception 'PRIVATE_TRACK_OWNER_REQUIRED' using errcode='42501'; end if;
  select version into current_version from public.onlylaps_track_sector_defaults where track_id=m.id;
  if coalesce(current_version,0) is distinct from p_expected_version then raise exception 'SECTOR_VERSION_CHANGED'; end if;
  errors:=onlyfast_private.release_2027_scan_errors(to_jsonb(m) || jsonb_build_object('source','track_scan'),jsonb_build_array(jsonb_build_object('sector_count',p_sector_count,'lines',p_lines)));
  if jsonb_array_length(errors)>0 then raise exception 'INVALID_SECTOR_LAYOUT: %',errors; end if;
  for line in select * from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(line->'progress') is distinct from 'number' or (line->>'progress')::numeric<=last_progress or (line->>'progress')::numeric>0.96 or ((line->>'progress')::numeric-last_progress)<0.04 then raise exception 'INVALID_SECTOR_ORDER'; end if;
    last_progress:=(line->>'progress')::numeric;
  end loop;
  insert into public.onlylaps_track_sector_defaults(track_id,owner_id,sector_count,version,lines) values(m.id,auth.uid(),p_sector_count,coalesce(current_version,0)+1,p_lines)
    on conflict(track_id) do update set sector_count=excluded.sector_count,version=excluded.version,lines=excluded.lines;
  return public.get_track_trace_edit_map(m.id);
end $$;

create function onlyfast_private.rename_track_trace_session_release(p_session_id uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform onlyfast_private.require_2027_track_trace_write();
  if p_name is null or length(btrim(p_name))>80 or p_name ~ '[<>\n\r]' then
    raise exception 'INVALID_SESSION_NAME' using errcode='22023';
  end if;
  update public.onlylaps_timing_sessions set session_name=nullif(btrim(p_name),'')
    where id=p_session_id and user_id=auth.uid() and device_info->>'onlyfast_origin'='track_trace_2027';
  if not found then raise exception 'SESSION_UNAVAILABLE' using errcode='42501'; end if;
end;
$$;

create function public.update_track_trace_private_map(p_track_id uuid,p_expected_version integer,p_changes jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select onlyfast_private.update_track_trace_private_map_release(p_track_id,p_expected_version,p_changes);
$$;

create function public.save_track_trace_sector_layout(p_track_id uuid,p_expected_version integer,p_sector_count integer,p_lines jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select onlyfast_private.save_track_trace_sector_layout_release(p_track_id,p_expected_version,p_sector_count,p_lines);
$$;

create function public.rename_track_trace_session(p_session_id uuid,p_name text)
returns void language sql security invoker set search_path='' as $$
  select onlyfast_private.rename_track_trace_session_release(p_session_id,p_name);
$$;

revoke all on function onlyfast_private.release_2027_point_valid(jsonb), onlyfast_private.release_2027_distance(jsonb,jsonb),
  onlyfast_private.release_2027_scan_errors(jsonb,jsonb) from public,anon,authenticated;
revoke all on function onlyfast_private.require_2027_track_trace_write(), public.get_track_trace_edit_map(uuid),
  onlyfast_private.update_track_trace_private_map_release(uuid,integer,jsonb), onlyfast_private.save_track_trace_sector_layout_release(uuid,integer,integer,jsonb),
  onlyfast_private.rename_track_trace_session_release(uuid,text), public.update_track_trace_private_map(uuid,integer,jsonb),
  public.save_track_trace_sector_layout(uuid,integer,integer,jsonb), public.rename_track_trace_session(uuid,text) from public,anon;
grant execute on function onlyfast_private.require_2027_track_trace_write(), public.get_track_trace_edit_map(uuid),
  onlyfast_private.update_track_trace_private_map_release(uuid,integer,jsonb), onlyfast_private.save_track_trace_sector_layout_release(uuid,integer,integer,jsonb),
  onlyfast_private.rename_track_trace_session_release(uuid,text), public.update_track_trace_private_map(uuid,integer,jsonb),
  public.save_track_trace_sector_layout(uuid,integer,integer,jsonb), public.rename_track_trace_session(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
