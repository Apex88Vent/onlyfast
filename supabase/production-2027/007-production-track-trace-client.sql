begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

-- The public 2027 client uses the existing owner-scoped production recorder.
-- Existing clients can still reach the original dispatcher directly.
create function onlyfast_private.onlyfast_track_trace_release_operation(p_operation text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  setup_id uuid;
  requested_session uuid;
  linked_session uuid;
  input_scan jsonb;
  result jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  if jsonb_typeof(p_args) is distinct from 'object' or pg_column_size(p_args) > 7500000 then
    raise exception 'Invalid Track Trace request' using errcode = '22023';
  end if;

  case p_operation
    when 'create_track_trace_session' then
      setup_id := (p_args->>'p_setup_id')::uuid;
      requested_session := (p_args->>'p_session_id')::uuid;
      if setup_id is not null then
        -- Use the same lock as the existing link editor. Keep retries idempotent
        -- and never replace a previous association while preparing a recording.
        perform 1 from public.race_setups where id=setup_id and user_id=uid for update;
        if not found then raise exception 'Setup unavailable' using errcode = '42501'; end if;
        result := public.onlyfast_track_trace_2027(uid,'list_track_trace_link_candidates',jsonb_build_object('p_setup_id',setup_id));
        if result->>'editable' is distinct from 'true' then raise exception 'Setup is read-only' using errcode = '42501'; end if;
        linked_session := (result->>'current_session_id')::uuid;
        if linked_session is not null and linked_session is distinct from requested_session then
          raise exception 'This setup already has a linked session' using errcode = '23505';
        end if;
      end if;
      result := public.onlyfast_track_trace_2027(uid,p_operation,p_args);
      if setup_id is not null and linked_session is null then
        perform public.onlyfast_set_onlylaps_session_link(uid,setup_id,requested_session,'manual',null);
      end if;
      return result;
    when 'list_track_trace_sessions' then
      setup_id := (p_args->>'p_setup_id')::uuid;
      if setup_id is null then return public.onlyfast_track_trace_2027(uid,p_operation,p_args); end if;
      result := public.onlyfast_track_trace_2027(uid,'get_track_trace_setup_context',jsonb_build_object('p_setup_id',setup_id));
      if result->>'linked' = 'true' then return jsonb_build_array(result->'context'->'session'); end if;
      return '[]';
    when 'begin_track_trace_recording','append_track_trace_samples','complete_track_trace_recording','get_track_trace_session',
         'get_track_trace_samples','get_track_trace_setup_context','list_track_trace_link_candidates','set_track_trace_session_link' then
      return public.onlyfast_track_trace_2027(uid,p_operation,p_args);
    when 'save_track_trace_scan_details' then
      input_scan := p_args->'p_scan';
      if jsonb_typeof(input_scan) is distinct from 'object' then raise exception 'Invalid circuit metadata' using errcode = '22023'; end if;
      return public.onlyfast_track_trace_2027(uid,'save_track_trace_scan',jsonb_set(p_args,'{p_scan}',
        input_scan || jsonb_build_object('description', input_scan->>'community_location')));
    else
      raise exception 'Unknown Track Trace operation' using errcode = '22023';
  end case;
end;
$$;

create function public.onlyfast_track_trace_release_operation(p_operation text, p_args jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select onlyfast_private.onlyfast_track_trace_release_operation(p_operation,p_args);
$$;

create function public.search_track_trace_tracks(p_search text default '',p_offset integer default 0,p_scope text default 'available')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  perform onlyfast_private.require_2027_track_trace_read();
  return coalesce((select jsonb_agg(t.payload order by t.sort_name,t.id) from (
    select m.id,lower(m.track_name) as sort_name,to_jsonb(m) || jsonb_build_object(
      'is_owner',true,'publication_status','private','community_location',m.description,
      'can_select',m.is_active and case when jsonb_typeof(m.start_finish_path)='array' then jsonb_array_length(m.start_finish_path)>=2 else false end,
      'sector_defaults',coalesce((select jsonb_agg(d) from public.onlylaps_track_sector_defaults d where d.track_id=m.id),'[]'),
      'user_sectors',coalesce((select jsonb_agg(u) from public.onlylaps_user_track_sectors u where u.track_id=m.id and u.user_id=auth.uid()),'[]')) as payload
    from public.onlylaps_track_maps m
    where m.user_id=auth.uid() and not m.is_open_route and p_scope in ('available','mine')
      and (p_search is null or strpos(lower(coalesce(m.track_name,'')||' '||coalesce(m.description,'')),lower(left(btrim(p_search),100)))>0)
    order by lower(m.track_name),m.id limit 50 offset greatest(0,least(coalesce(p_offset,0),10000))
  ) t),'[]');
end;
$$;

revoke all on function onlyfast_private.onlyfast_track_trace_release_operation(text,jsonb),
  public.onlyfast_track_trace_release_operation(text,jsonb),public.search_track_trace_tracks(text,integer,text) from public,anon;
grant execute on function onlyfast_private.onlyfast_track_trace_release_operation(text,jsonb),
  public.onlyfast_track_trace_release_operation(text,jsonb),public.search_track_trace_tracks(text,integer,text) to authenticated;
notify pgrst, 'reload schema';
commit;
