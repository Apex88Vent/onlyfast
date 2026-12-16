begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

create function public.get_onlyfast_2027_account_access()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'tier', public.get_onlyfast_2027_billing_status()->>'tier',
    'active_class', s.state->>'active_class',
    'selection_required', coalesce((s.state->>'selection_required')::boolean, false))
  from (select public.get_active_race_class_state() as state) s
  where auth.uid() is not null and coalesce((public.get_onlyfast_2027_release_controls()->>'january_activation')::boolean,false);
$$;

create function public.get_onlyfast_2027_setup_edit_state(p_setup_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('readable', true, 'editable',
    public.get_onlyfast_2027_billing_status()->>'tier' <> 'unsubscribed'
    and public.onlyfast_can_save_setup_class(auth.uid(), r.race_class))
  from public.race_setups r
  where r.id = p_setup_id and r.user_id = auth.uid()
    and coalesce((public.get_onlyfast_2027_release_controls()->>'january_activation')::boolean,false);
$$;

create function public.get_track_trace_permission()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('feature','track_trace','tier',c.tier,
    'allowed',c.released,'can_read_history',c.released,'read_only',c.released and not c.writable,
    'can_record',c.writable,'can_modify',c.writable,'can_read_archived',c.writable,
    'session_limit',null,'capabilities',jsonb_build_array())
  from (
    select s.tier,s.released,(s.released and s.enforced and s.tier in ('pro','factory','team','admin')) as writable
    from (
      select public.get_onlyfast_2027_billing_status()->>'tier' as tier,
        coalesce((flags->>'track_trace')::boolean,false) as released,
        coalesce((flags->>'entitlement_enforcement')::boolean,false) as enforced
      from (select public.get_onlyfast_2027_release_controls() as flags) r
    ) s
  ) c where auth.uid() is not null;
$$;

create function onlyfast_private.require_2027_track_trace_read()
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null or public.get_track_trace_permission()->>'can_read_history' is distinct from 'true' then
    raise exception 'Track Trace access unavailable' using errcode = '42501';
  end if;
end;
$$;

create function public.get_track_trace_review_bundle(p_session_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare context jsonb; m jsonb; layout jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  context := public.onlyfast_track_trace_2027(auth.uid(),'get_track_trace_session',jsonb_build_object('p_session_id',p_session_id));
  select to_jsonb(t) into m from public.onlylaps_track_maps t where t.id=(context->'session'->>'track_map_id')::uuid;
  select jsonb_build_object('sectorCount',s.sector_count,'version',s.version,'source',s.kind,'lines',s.lines) into layout from (
    select u.sector_count,u.version,u.lines,'user_override' kind,0 priority from public.onlylaps_user_track_sectors u
      where u.track_id=(context->'session'->>'track_map_id')::uuid and u.user_id=auth.uid()
    union all select d.sector_count,d.version,d.lines,'track_default',1 from public.onlylaps_track_sector_defaults d
      where d.track_id=(context->'session'->>'track_map_id')::uuid
  ) s order by priority limit 1;
  return context || jsonb_build_object('map',m,'layout',layout,'sample_count',(
    select count(*) from public.onlylaps_telemetry_samples where timing_session_id=p_session_id and user_id=auth.uid()));
end;
$$;

create function public.get_track_trace_telemetry_page(p_session_id uuid,p_after_time timestamptz default null,p_after_id bigint default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  perform onlyfast_private.require_2027_track_trace_read();
  if not exists (select 1 from public.onlylaps_timing_sessions where id=p_session_id and user_id=auth.uid()) then
    raise exception 'Session unavailable' using errcode = '42501';
  end if;
  if (p_after_time is null) <> (p_after_id is null) then raise exception 'Invalid telemetry cursor' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(r.data order by r.recorded_at,r.id) from (
    select t.id,t.recorded_at,to_jsonb(t)||jsonb_build_object('id',t.id::text) data from public.onlylaps_telemetry_samples t
    where t.timing_session_id=p_session_id and t.user_id=auth.uid()
      and (p_after_time is null or (t.recorded_at,t.id)>(p_after_time,p_after_id))
    order by t.recorded_at,t.id limit 500
  ) r),'[]');
end;
$$;

create function public.list_track_trace_session_cards(p_offset integer default 0)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare sessions jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  sessions := public.onlyfast_track_trace_2027(auth.uid(),'list_track_trace_sessions',jsonb_build_object('p_offset',p_offset));
  return coalesce((select jsonb_agg(j||jsonb_build_object(
    'lap_count',l.lap_count,'valid_lap_count',l.valid_lap_count,'fastest_lap_ms',l.fastest_lap_ms,'average_lap_ms',l.average_lap_ms,
    'sample_count',(select count(*) from public.onlylaps_telemetry_samples t where t.timing_session_id=(j->>'id')::uuid and t.user_id=auth.uid()),
    'track_name',(select m.track_name from public.onlylaps_track_maps m where m.id=(j->>'track_map_id')::uuid)))
    from jsonb_array_elements(sessions) j cross join lateral (
      select count(*) as lap_count,count(*) filter(where lt.is_valid) as valid_lap_count,
        min(lt.duration_ms) filter(where lt.is_valid) as fastest_lap_ms,
        (avg(lt.duration_ms) filter(where lt.is_valid))::integer as average_lap_ms
      from public.onlylaps_lap_times lt where lt.timing_session_id=(j->>'id')::uuid and lt.user_id=auth.uid()
    ) l),'[]');
end;
$$;

create function public.get_track_trace_review_summary(p_session_id uuid default null,p_setup_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare context jsonb; linked jsonb; session jsonb; device jsonb;
begin
  perform onlyfast_private.require_2027_track_trace_read();
  if (p_session_id is null) = (p_setup_id is null) then raise exception 'One review scope is required' using errcode = '22023'; end if;
  if p_setup_id is not null then
    linked := public.onlyfast_track_trace_2027(auth.uid(),'get_track_trace_setup_context',jsonb_build_object('p_setup_id',p_setup_id));
    if linked->>'linked' is distinct from 'true' then return null; end if;
    context := linked->'context';
  else
    context := public.onlyfast_track_trace_2027(auth.uid(),'get_track_trace_session',jsonb_build_object('p_session_id',p_session_id));
  end if;
  session := (context->'session')-'corner_analysis'-'corner_definitions'-'automatic_start_finish_data'-'manual_start_finish_data'-'recording_diagnostics';
  device := coalesce(session->'device_info','{}'::jsonb);
  session := session || jsonb_build_object('device_info',jsonb_build_object(
    'sessionStatus',device->'sessionStatus','gpsErrorMessage',device->'gpsErrorMessage',
    'gForceConvention',device->'gForceConvention','phoneMountOrientation',device->'phoneMountOrientation'));
  return context || jsonb_build_object('session',session,
    'laps',coalesce((select jsonb_agg(l.value-'raw_trace'-'smoothed_trace'-'smoothing_summary'-'corner_analysis' order by (l.value->>'lap_number')::integer)
      from jsonb_array_elements(coalesce(context->'laps','[]'::jsonb)) l),'[]'::jsonb),
    'analysis',coalesce((select jsonb_agg(jsonb_build_object('id',a.value->'id','summary_text',a.value->'summary_text','optimum_lap_time_ms',a.value->'optimum_lap_time_ms'))
      from jsonb_array_elements(coalesce(context->'analysis','[]'::jsonb)) a),'[]'::jsonb));
end;
$$;

revoke all on function public.get_onlyfast_2027_account_access(),public.get_onlyfast_2027_setup_edit_state(uuid),
  public.get_track_trace_permission(),onlyfast_private.require_2027_track_trace_read(),public.get_track_trace_review_bundle(uuid),
  public.get_track_trace_telemetry_page(uuid,timestamptz,bigint),public.list_track_trace_session_cards(integer),
  public.get_track_trace_review_summary(uuid,uuid) from public,anon;
grant execute on function public.get_onlyfast_2027_account_access(),public.get_onlyfast_2027_setup_edit_state(uuid),
  public.get_track_trace_permission(),onlyfast_private.require_2027_track_trace_read(),public.get_track_trace_review_bundle(uuid),
  public.get_track_trace_telemetry_page(uuid,timestamptz,bigint),public.list_track_trace_session_cards(integer),
  public.get_track_trace_review_summary(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
