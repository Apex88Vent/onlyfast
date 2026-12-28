-- STAGED ONLY. No approval row means early acquisition is impossible.
do $guard$
begin
  if not exists(select 1 from onlyfast_private.billing2027_launch_state where phase='pending' and lease is null)
    or exists(select 1 from cron.job where active and jobname like 'onlyfast-2027-%')
    or exists(select 1 from onlyfast_private.billing2027_release_controls where enabled<>(control='ingestion'))
    or (select count(*) from pg_catalog.pg_proc where case when proname in ('billing2027_launch_worker','billing2027_claim','billing2027_status') then md5(pg_get_functiondef(oid)) end in ('d9a417e9eb741b8e60415f74c0c21d3b','6af84fae5bb0f2acefeca30228b1db6a','31b60d345de915fe25050e4a4dce94da') and proname in ('billing2027_launch_worker','billing2027_claim','billing2027_status'))<>3
  then raise exception 'RELEASE_BASELINE_CHANGED'; end if;
end $guard$;
create table onlyfast_private.tulsa_release (
 singleton boolean primary key default true check(singleton),
 approved_sha text not null check(approved_sha='fc12f55e46a1b41ba6bcd3752c240186ca34eb8a'),
 manifest_verified boolean not null check(manifest_verified),
 acquisition_verified boolean not null check(acquisition_verified),
 native_compatibility_verified boolean not null check(native_compatibility_verified),
 paywall_verified boolean not null check(paywall_verified),
 expires_at timestamptz not null check(expires_at<='2026-12-29T08:00Z'),
 reconciled_at timestamptz, captured_at timestamptz, added integer, eligible integer
);
revoke all on onlyfast_private.tulsa_release from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.billing2027_launch_worker(p_step text, p_token uuid DEFAULT NULL::uuid, p_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  launch timestamptz := coalesce((select starts_at from onlyfast_private.billing2027_release_controls where control='january_activation' and enabled),'2027-01-01T08:00:00Z'::timestamptz);
  early onlyfast_private.tulsa_release%rowtype;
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
  select * into early from onlyfast_private.tulsa_release where singleton;
  if p_step='record-final' then
    perform 1 from onlyfast_private.billing2027_launch_state where singleton and phase in ('pending','cutover') and (lease_until is null or lease_until<=current_timepoint) for update;
    if not found or early.expires_at is null or early.expires_at<=current_timepoint or current_timepoint<'2026-12-28T08:00Z'
      or exists(select 1 from cron.job where jobname like 'onlyfast-2027-%' and active)
      or not onlyfast_private.billing2027_feature_enabled('ingestion')
      or onlyfast_private.billing2027_feature_enabled('purchase_ui')
      or not exists(select 1 from pg_catalog.pg_trigger where tgname='phase3b_prelaunch_rookie' and tgenabled in ('O','A'))
      or exists(select 1 from public.user_subscriptions u where u.subscription_source='revenuecat'
        and u.status in ('active','trialing','grace') and not exists (
          select 1 from onlyfast_private.billing2027_provider_state s join onlyfast_private.billing2027_products p on s.registry_id=p.id
          where s.user_id=u.user_id and s.expires_at>current_timepoint and s.status in ('active','trialing','grace')
            and p.enabled and p.environment='production' and (p.tier=u.plan or (p.tier='factory' and u.plan in ('teams','team')))))
    then raise exception 'EARLY_RELEASE_NOT_READY'; end if;
    update onlyfast_private.tulsa_release set reconciled_at=current_timepoint,
      added=public.billing2027_capture_rookie_cohort() where singleton;
    update onlyfast_private.tulsa_release set captured_at=clock_timestamp(),
      eligible=(select count(*) from onlyfast_private.billing2027_cohorts where cohort='rookie' and eligible)
      where singleton returning * into strict early;
    return jsonb_build_object('captured',early.captured_at,'eligible',early.eligible);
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
      'rookieCaptureConfirmed', early.captured_at is not null and early.captured_at>=early.reconciled_at and early.eligible>0,
      'trackTraceRpc', to_regprocedure('public.onlyfast_track_trace_2027(uuid,text,jsonb)') is not null,
      'setupAssist', to_regprocedure('public.get_onlyfast_2027_account_access()') is not null);
  end if;

  if p_step in ('acquire','begin','activate') and not exists(select 1 from onlyfast_private.billing2027_launch_state where phase in ('live','held')) then
    if (early.expires_at>current_timepoint and early.captured_at between current_timepoint-interval '5 minutes' and current_timepoint
       and early.captured_at>=early.reconciled_at and early.eligible>0) is not true
       or exists(select 1 from cron.job where jobname like 'onlyfast-2027-%' and active)
       then raise exception 'FINAL_EVIDENCE_REQUIRED'; end if;
    if p_step='begin' then launch:=current_timepoint; end if;
  end if;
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
$function$
;
CREATE OR REPLACE FUNCTION onlyfast_private.billing2027_claim(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare at_time timestamptz:=onlyfast_private.billing2027_now(); c onlyfast_private.billing2027_claims%rowtype;
begin
  if not onlyfast_private.billing2027_feature_enabled('january_activation') or
    not onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') then raise exception 'CLAIM_DISABLED' using errcode='42501'; end if;
  if p_uid is null or p_uid is distinct from auth.uid() then raise exception 'CLAIM_ACCOUNT_REQUIRED' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text,0));
  select * into c from onlyfast_private.billing2027_claims where user_id=p_uid;
  if found then return jsonb_build_object('claimed_at',c.claimed_at,'expires_at',c.expires_at,'repeated',true); end if;
  if at_time<coalesce((select starts_at from onlyfast_private.billing2027_release_controls where control='january_activation' and enabled),'2027-01-01T08:00:00Z'::timestamptz) or at_time>='2027-01-31T08:00:00Z' then raise exception 'CLAIM_WINDOW_CLOSED' using errcode='42501'; end if;
  if not onlyfast_private.billing2027_release_started() then raise exception 'CLAIM_DISABLED' using errcode='42501'; end if;
  if not exists(select 1 from onlyfast_private.billing2027_cohorts where user_id=p_uid and cohort='rookie' and eligible and captured_at<'2027-01-01T08:00:00Z')
    or onlyfast_private.billing2027_tier(p_uid)<>'rookie'
    or exists(select 1 from onlyfast_private.billing2027_provider_state where user_id=p_uid)
    or exists(select 1 from public.user_subscriptions where user_id=p_uid and (stripe_subscription_id is not null or revenuecat_product_id is not null)) then
    raise exception 'ROOKIE_PROMOTION_NOT_ELIGIBLE' using errcode='42501'; end if;
  insert into onlyfast_private.billing2027_claims values(p_uid,at_time,at_time+interval '720 hours') returning * into c;
  insert into onlyfast_private.billing2027_events(provider,event_id,user_id,event_type,observed_at,processed_at,outcome)
    values('promotion','rookie-30-days',p_uid,'CLAIM',at_time,at_time,'applied');
  return jsonb_build_object('claimed_at',c.claimed_at,'expires_at',c.expires_at,'repeated',false);
end $function$
;
CREATE OR REPLACE FUNCTION onlyfast_private.billing2027_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); t text; at_time timestamptz:=onlyfast_private.billing2027_now(); sub record; c record; pr record; boundary timestamptz;
  legacy_row public.user_subscriptions%rowtype; legacy_exp timestamptz;
begin
  if uid is null then raise exception 'BILLING_AUTH_REQUIRED' using errcode='42501'; end if;
  t:=onlyfast_private.billing2027_tier(uid);
  select s.*,p.interval,p.store,p.tier into sub from onlyfast_private.billing2027_provider_state s
    join onlyfast_private.billing2027_products p on p.id=s.registry_id where s.user_id=uid
      and s.status in ('active','trialing','grace') and s.expires_at>at_time and p.enabled
    order by case p.tier when 'factory' then 3 when 'pro' then 2 else 1 end desc,s.expires_at desc limit 1;
  select * into c from onlyfast_private.billing2027_claims where user_id=uid;
  select g.*, (g.status='protected' and at_time>=g.starts_at and (g.ends_at is null or at_time<g.ends_at)
      and (g.legacy_plan<>'pro' or g.verified_through>at_time)
      and s.expires_at>at_time and s.status in ('active','trialing','grace')
      and p.legacy and p.enabled and (p.tier=case when g.legacy_plan='pro' then 'pro' else 'factory' end)
      and p.product_id=g.product_id and s.lineage_id=g.lineage_id) is true as verified
    into pr from onlyfast_private.billing2027_protection g
      left join onlyfast_private.billing2027_provider_state s using(user_id,provider,provider_key)
      left join onlyfast_private.billing2027_products p on p.id=s.registry_id
    where g.user_id=uid order by verified desc,g.updated_at desc,g.provider,g.provider_key limit 1;
  select * into legacy_row from public.user_subscriptions where user_id=uid;
  legacy_exp:=case when legacy_row.subscription_source='revenuecat' then legacy_row.revenuecat_expires_at else legacy_row.current_period_end end;
  if legacy_row.subscription_source='revenuecat' and onlyfast_private.billing2027_release_started()
    and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') then legacy_exp:=null; end if;
  if sub.user_id is not null or legacy_row.plan not in ('pro','team','teams') or legacy_row.status not in ('active','trialing') or legacy_exp<=at_time then legacy_exp:=null; end if;
  boundary:=case when sub.expires_at>at_time then sub.expires_at when c.expires_at>at_time then c.expires_at
    when legacy_exp>at_time then legacy_exp when t='rookie' then '2027-01-31T08:00:00Z'::timestamptz else null end;
  return jsonb_build_object('version',1,'user_id',uid,'server_now',at_time,'tier',t,'valid_until',boundary,
    'provider',coalesce(sub.provider,case when legacy_exp>at_time then legacy_row.subscription_source end),
    'store',coalesce(sub.store,case when legacy_exp>at_time then coalesce(legacy_row.revenuecat_store,'stripe') end),
    'interval',sub.interval,'status',coalesce(sub.status,case when legacy_exp>at_time then legacy_row.status end),
    'expires_at',coalesce(sub.expires_at,legacy_exp),'trial_ends_at',sub.trial_ends_at,'will_renew',sub.will_renew,
    'promo_claimed_at',c.claimed_at,'promo_expires_at',c.expires_at,
    'claim_window_start',coalesce((select starts_at from onlyfast_private.billing2027_release_controls where control='january_activation' and enabled),'2027-01-01T08:00:00Z'::timestamptz),'claim_window_end','2027-01-31T08:00:00Z',
    'claim_eligible',onlyfast_private.billing2027_release_started()
      and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') and t='rookie' and at_time>=coalesce((select starts_at from onlyfast_private.billing2027_release_controls where control='january_activation' and enabled),'2027-01-01T08:00:00Z'::timestamptz) and at_time<'2027-01-31T08:00:00Z'
      and c.user_id is null and not exists(select 1 from onlyfast_private.billing2027_provider_state where user_id=uid)
      and not exists(select 1 from public.user_subscriptions where user_id=uid and (stripe_subscription_id is not null or revenuecat_product_id is not null))
      and exists(select 1 from onlyfast_private.billing2027_cohorts where user_id=uid and cohort='rookie' and eligible),
    'grandfathered',coalesce(pr.verified,false),
    'protection_status',pr.status,'protection_ends_at',pr.ends_at);
end $function$
;

