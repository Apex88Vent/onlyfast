-- Installs the worker's database interface without scheduling or enabling a release.
begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

create table onlyfast_private.billing2027_launch_state (
  singleton boolean primary key default true check (singleton),
  phase text not null default 'pending' check (phase in ('pending', 'cutover', 'live', 'held')),
  lease uuid,
  lease_until timestamptz,
  last_failure text,
  updated_at timestamptz not null default now(),
  check ((lease is null) = (lease_until is null))
);
alter table onlyfast_private.billing2027_launch_state enable row level security;
revoke all on onlyfast_private.billing2027_launch_state from public, anon, authenticated, service_role;
insert into onlyfast_private.billing2027_launch_state default values;

-- Invoked from an Edge Function and accessible only to the production server role.
create function public.billing2027_launch_worker(p_step text, p_token uuid default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  launch constant timestamptz := '2027-01-01 08:00:00+00';
  current_timepoint timestamptz := clock_timestamp();
  state onlyfast_private.billing2027_launch_state%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'LAUNCH_SERVICE_ROLE_REQUIRED' using errcode='42501';
  end if;
  if p_step = 'install-scheduler-key' then
    if current_timepoint >= launch or p_code is null or p_code !~ '^Bearer [A-Za-z0-9_-]{55,128}$' then
      raise exception 'LAUNCH_SCHEDULER_KEY_REJECTED';
    end if;
    if not exists (select 1 from vault.secrets where name='onlyfast_2027_launch_authorization') then
      perform vault.create_secret(p_code, 'onlyfast_2027_launch_authorization', 'OnlyFast January worker authorization');
    elsif not exists (select 1 from vault.decrypted_secrets
        where name='onlyfast_2027_launch_authorization' and decrypted_secret=p_code) then
      raise exception 'LAUNCH_SCHEDULER_KEY_ALREADY_DIFFERENT';
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_step = 'inspect' then
    return jsonb_build_object(
      'serverNow', current_timepoint,
      'controls', (select jsonb_object_agg(control, enabled) from onlyfast_private.billing2027_release_controls),
      'phase', (select phase from onlyfast_private.billing2027_launch_state),
      'legacyNativeAccounts', (select coalesce(jsonb_agg(user_id order by user_id), '[]'::jsonb)
        from public.user_subscriptions where revenuecat_product_id is not null
          and subscription_source = 'revenuecat' and status in ('active', 'trialing', 'grace')),
      'rookieCount', (select count(*) from onlyfast_private.billing2027_cohorts where cohort='rookie' and eligible),
      'grandfathering', (select coalesce(jsonb_object_agg(status, total), '{}'::jsonb)
        from (select status, count(*) as total from onlyfast_private.billing2027_protection group by status) s),
      'rookieCaptureConfirmed', exists (select 1 from cron.job_run_details
        where status='succeeded' and command like '%billing2027_capture_rookie_cohort%'
          and start_time >= launch - interval '5 minutes' and start_time < launch),
      'trackTraceRpc', to_regprocedure('public.onlyfast_track_trace_2027(uuid,text,jsonb)') is not null,
      'setupAssist', to_regprocedure('public.get_onlyfast_2027_account_access()') is not null);
  end if;

  if current_timepoint < launch then raise exception 'LAUNCH_TOO_EARLY'; end if;
  if p_token is null then raise exception 'LAUNCH_TOKEN_REQUIRED'; end if;
  select * into strict state from onlyfast_private.billing2027_launch_state where singleton for update;
  if p_step = 'acquire' then
    if state.lease_until > current_timepoint then return null; end if;
    update onlyfast_private.billing2027_launch_state
      set lease=p_token, lease_until=current_timepoint + interval '5 minutes' where singleton;
    return jsonb_build_object('token', p_token, 'phase', state.phase,
      'previousFailure', state.last_failure is not null, 'serverNow', current_timepoint);
  end if;
  if state.lease is distinct from p_token or state.lease_until <= current_timepoint then
    raise exception 'LAUNCH_LEASE_LOST';
  end if;
  case p_step
  when 'begin' then
    if state.phase <> 'pending' or onlyfast_private.billing2027_feature_enabled('purchase_ui') or
      not onlyfast_private.billing2027_feature_enabled('ingestion') then raise exception 'LAUNCH_START_STATE_INVALID'; end if;
    update onlyfast_private.billing2027_release_controls
      set enabled=true, starts_at=case when control='january_activation' then launch else null end
      where control in ('january_activation','offering_selection','new_product_ingestion');
    update onlyfast_private.billing2027_launch_state set phase='cutover', updated_at=current_timepoint where singleton;
  when 'activate' then
    if state.phase <> 'cutover' or not onlyfast_private.billing2027_release_started() or
      not onlyfast_private.billing2027_feature_enabled('ingestion') or
      not onlyfast_private.billing2027_feature_enabled('new_product_ingestion') or
      not onlyfast_private.billing2027_feature_enabled('offering_selection') then
      raise exception 'LAUNCH_CHECKOUT_STATE_INVALID';
    end if;
    update onlyfast_private.billing2027_release_controls set enabled=true
      where control in ('entitlement_enforcement','onboarding','track_trace','purchase_ui');
    update onlyfast_private.billing2027_launch_state
      set phase='live', last_failure=null, updated_at=current_timepoint where singleton;
  when 'hold' then
    if p_code is null or p_code !~ '^[A-Z0-9_]{1,100}$' then raise exception 'INVALID_LAUNCH_FAILURE'; end if;
    update onlyfast_private.billing2027_release_controls set enabled=false where control='purchase_ui';
    update onlyfast_private.billing2027_launch_state set phase=case when state.phase='live' then 'held' else state.phase end,
      last_failure=p_code, updated_at=current_timepoint where singleton;
    raise log 'OnlyFast January launch held purchasing: %', p_code;
  when 'complete' then
    update onlyfast_private.billing2027_launch_state set lease=null, lease_until=null where singleton;
  else
    raise exception 'UNKNOWN_LAUNCH_STEP';
  end case;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.billing2027_launch_worker(text,uuid,text) from public, anon, authenticated;
grant execute on function public.billing2027_launch_worker(text,uuid,text) to service_role;
commit;
