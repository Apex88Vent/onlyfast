-- Keep a single editable draft per original, even after an earlier copy was published.
create or replace function onlyfast_private.copy_trace_scan(p_track_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare m public.onlylaps_track_maps; target uuid; errors jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_write();
  select * into m from public.onlylaps_track_maps where id=p_track_id and user_id=auth.uid()
    and is_active and not is_open_route and publication_status='private'
    and source='track_scan' and map_source='track_scan' and scan_status='scanned' for update;
  if not found then raise exception 'SCAN_UNAVAILABLE' using errcode='42501'; end if;
  select c.copy_id into target from onlyfast_private.trace_scan_copies c
    join public.onlylaps_track_maps t on t.id=c.copy_id and t.user_id=auth.uid()
    where c.original_id=m.id and t.publication_status='private' and t.is_active;
  if found then return target; end if;
  errors:=onlyfast_private.release_2027_scan_errors(to_jsonb(m),coalesce(
    (select jsonb_agg(to_jsonb(d)) from public.onlylaps_track_sector_defaults d where d.track_id=m.id),'[]'));
  if errors<>'[]' then raise exception 'INVALID_SCAN'; end if;
  insert into public.onlylaps_track_maps(user_id,name,source,track_name,area_key,center_lat,center_lng,
    center_latitude,center_longitude,bbox,outside_path,start_finish_path,inside_path,
    track_type,track_shape,track_length,track_length_meters,estimated_length_meters,facility_key,facility_name,
    direction,corner_definitions,corner_detection_version,created_by,publication_status)
  values(m.user_id,m.track_name,'onlyfast_track_trace_2027',m.track_name,m.area_key,m.center_lat,m.center_lng,
    m.center_latitude,m.center_longitude,m.bbox,onlyfast_private.trace_coordinates(m.outside_path),
    onlyfast_private.trace_coordinates(m.start_finish_path),onlyfast_private.trace_coordinates(m.inside_path),
    m.track_type,m.track_shape,m.track_length,m.track_length_meters,m.estimated_length_meters,m.facility_key,m.facility_name,
    m.direction,m.corner_definitions,m.corner_detection_version,m.user_id,'private') returning id into target;
  insert into public.onlylaps_track_sector_defaults(track_id,owner_id,sector_count,version,lines,confidence)
    select target,m.user_id,sector_count,1,lines,confidence from public.onlylaps_track_sector_defaults where track_id=m.id;
  insert into onlyfast_private.trace_scan_copies values(m.id,target) on conflict(original_id) do update set copy_id=excluded.copy_id;
  return target;
end;
$$;

create function onlyfast_private.trace_editor_details(p_track_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  result:=onlyfast_private.get_community_2027_map(p_track_id);
  if result is not null then
    return result || jsonb_build_object('submission',(select jsonb_build_object('status',q.status,'review_note',q.review_note)
      from onlyfast_private.community_track_submissions q where q.submitted_by=auth.uid() and q.track_id=p_track_id));
  end if;
  perform onlyfast_private.require_2027_track_trace_write();
  select onlyfast_private.community_2027_map_data(m)||jsonb_build_object('is_owner',true,'requires_copy',true)
    into result from public.onlylaps_track_maps m where m.id=p_track_id and m.user_id=auth.uid()
    and m.source='track_scan' and m.is_active and m.publication_status='private' and not m.is_open_route
    and m.map_source='track_scan' and m.scan_status='scanned';
  if result is null then raise exception 'CIRCUIT_UNAVAILABLE' using errcode='42501'; end if;
  return result;
end;
$$;
revoke all on function onlyfast_private.trace_editor_details(uuid) from public,anon;
grant execute on function onlyfast_private.trace_editor_details(uuid) to authenticated;
create or replace function public.get_track_trace_edit_map(p_track_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select onlyfast_private.trace_editor_details(p_track_id);
$$;
