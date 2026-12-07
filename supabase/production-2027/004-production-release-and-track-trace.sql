-- Preserves the production dispatcher signature and the existing assignment
-- gate before launch. The new gate protects that same owner-scoped backend.
begin;
set local lock_timeout='5s';
select onlyfast_private.assert_billing2027_production();

create function onlyfast_private.billing2027_release_started()
returns boolean language sql stable set search_path='' as $$
  select onlyfast_private.billing2027_now()>='2027-01-01T08:00:00Z'
    and onlyfast_private.billing2027_feature_enabled('january_activation');
$$;
revoke all on function onlyfast_private.billing2027_release_started() from public,anon,authenticated,service_role;

create function public.get_onlyfast_2027_release_controls()
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'january_activation',onlyfast_private.billing2027_release_started(),
    'purchase_ui',onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('purchase_ui'),
    'offering_selection',onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('offering_selection'),
    'onboarding',onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('onboarding'),
    'entitlement_enforcement',onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement'),
    'track_trace',onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('track_trace'))
  where auth.uid() is not null;
$$;
revoke all on function public.get_onlyfast_2027_release_controls() from public,anon;
grant execute on function public.get_onlyfast_2027_release_controls() to authenticated;

do $migration$
declare definition text;
  original_gate constant text := 'if uid is null or uid is distinct from p_account_id or not onlyfast_private.track_trace_2027_assigned() then';
  new_gate constant text := $gate$if uid is null or uid is distinct from p_account_id or
    (not onlyfast_private.billing2027_release_started() and not onlyfast_private.track_trace_2027_assigned()) or
    (onlyfast_private.billing2027_release_started() and p_operation not in (
      'search_track_trace_tracks','list_track_trace_sessions','get_track_trace_session',
      'get_track_trace_samples','get_track_trace_setup_context','list_track_trace_link_candidates') and
      (not onlyfast_private.billing2027_feature_enabled('track_trace') or
       not onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') or
       onlyfast_private.billing2027_tier(uid) not in ('pro','factory','team','admin'))) then$gate$;
begin
  if (select md5(regexp_replace(replace(p.prosrc,E'\r\n',E'\n'),'[[:space:]]+',' ','g'))
    from pg_proc p where p.oid=to_regprocedure('onlyfast_private.track_trace_2027(uuid,text,jsonb)'))
    is distinct from '3cb314d2c77b3a6bd18f6b604b00eebe' then
    raise exception 'PRODUCTION_TRACK_TRACE_DISPATCHER_SOURCE_DRIFT';
  end if;
  definition:=pg_get_functiondef('onlyfast_private.track_trace_2027(uuid,text,jsonb)'::regprocedure);
  if length(definition)-length(replace(definition,original_gate,''))<>length(original_gate) then
    raise exception 'PRODUCTION_TRACK_TRACE_GATE_SOURCE_DRIFT';
  end if;
  execute replace(definition,original_gate,new_gate);
end $migration$;
notify pgrst,'reload schema';
commit;
