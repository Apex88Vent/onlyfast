begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

create function onlyfast_private.release_2027_membership(p_uid uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select case when onlyfast_private.billing2027_release_started()
    and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement')
    then onlyfast_private.billing2027_tier(p_uid)
    else onlyfast_private.membership_tier(p_uid) end;
$$;
revoke all on function onlyfast_private.release_2027_membership(uuid) from public,anon,authenticated;

create table onlyfast_private.timing_weekend_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  weekend_id uuid not null references onlyfast_private.setup_weekends(id) on delete cascade,
  used_count integer not null check (used_count > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, weekend_id)
);
alter table onlyfast_private.timing_weekend_usage enable row level security;
revoke all on onlyfast_private.timing_weekend_usage from public,anon,authenticated;

do $patch$
declare
  body text;
  routine regprocedure;
  old_line text;
begin
  foreach routine in array array['public.onlyfast_membership_for_user(uuid)'::regprocedure,
    'public.onlyfast_subscription_tier(uuid)'::regprocedure] loop
    body := pg_get_functiondef(routine);
    old_line := 'onlyfast_private.membership_tier(p_user_id)';
    if length(body)-length(replace(body,old_line,''))<>length(old_line) then raise exception 'Membership source changed: %',routine; end if;
    execute replace(body,old_line,'onlyfast_private.release_2027_membership(p_user_id)');
  end loop;

  body := pg_get_functiondef('onlyfast_private.has_unlimited_vehicles(uuid)'::regprocedure);
  old_line := 'public.onlyfast_subscription_tier(p_uid) in (''team'',''admin'')';
  if length(body)-length(replace(body,old_line,''))<>length(old_line) then raise exception 'Unlimited-class source changed'; end if;
  execute replace(body,old_line,'public.onlyfast_subscription_tier(p_uid) in (''team'',''factory'',''admin'')');

  body := pg_get_functiondef('onlyfast_private.guard_setup_limits()'::regprocedure);
  old_line := 'v_tier := onlyfast_private.membership_tier(new.user_id);';
  if length(body)-length(replace(body,old_line,''))<>length(old_line) then raise exception 'Setup membership source changed'; end if;
  body := replace(body,old_line,$guard$
    v_tier := onlyfast_private.release_2027_membership(new.user_id);
    if v_tier='unsubscribed' and onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') then
      raise exception 'SETUP_READ_ONLY' using errcode='42501';
    end if;
  $guard$);
  old_line := 'if v_tier=''rookie'' then';
  if length(body)-length(replace(body,old_line,''))<>length(old_line) then raise exception 'Setup limit source changed'; end if;
  execute replace(body,old_line,$guard$
    if v_tier='sportsman' and onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement') then
      if tg_op='INSERT' and not exists(select 1 from public.race_setups r where r.id=new.id and r.user_id=new.user_id) then
        if v_base then
          select count(*) into v_count from public.race_setups r where r.user_id=new.user_id and r.race_weekend_id is null;
          if v_count>=2 then raise exception 'SPORTSMAN_BASE_SETUP_LIMIT' using errcode='42501'; end if;
        elsif not exists(select 1 from public.race_setups r where r.user_id=new.user_id and r.race_weekend_id=new.race_weekend_id) then
          select count(distinct r.race_weekend_id) into v_count from public.race_setups r where r.user_id=new.user_id and r.race_weekend_id is not null;
          if v_count>=5 then raise exception 'SPORTSMAN_RACE_WEEKEND_LIMIT' using errcode='42501'; end if;
        end if;
      end if;
      if not v_base and v_weekend.created_at<=now()-interval '48 hours' then
        if tg_op='INSERT' or
          (to_jsonb(new)-array['updated_at','session_label','session_order','timing_data','race_schedule_id']) is distinct from
          (to_jsonb(old)-array['updated_at','session_label','session_order','timing_data','race_schedule_id']) then
          raise exception 'SPORTSMAN_SETUP_EDIT_LOCKED' using errcode='42501';
        end if;
      end if;
    end if;
    if v_tier='rookie' then
  $guard$);

  body := pg_get_functiondef('public.onlyfast_reserve_usage(uuid,text,uuid,text,uuid,boolean)'::regprocedure);
  if position('if p_feature=''assist'' then' in body)=0 or position('v_tier := onlyfast_private.membership_tier(p_user_id);' in body)=0
    or position('trim(r.setup_name)=u.race_weekend_key));' in body)=0 or position('v_tier=''rookie'' and not p_admin_override' in body)=0 then
    raise exception 'Usage reservation source changed';
  end if;
  body := replace(body,'v_tier := onlyfast_private.membership_tier(p_user_id);','');
  body := replace(body,'  v_tier text;',$usage$
    v_tier text;
    v_release boolean := onlyfast_private.billing2027_release_started() and onlyfast_private.billing2027_feature_enabled('entitlement_enforcement');
  $usage$);
  body := replace(body,'if p_feature=''assist'' then',$usage$
    v_tier := onlyfast_private.release_2027_membership(p_user_id);
    if v_release and v_tier='unsubscribed' and not p_admin_override then return jsonb_build_object('status','limit'); end if;
    if p_feature='assist' or (p_feature='timing' and v_release and v_tier='sportsman') then
  $usage$);
  body := replace(body,'v_limit := 1;',$usage$
    v_limit := case when p_feature='timing' then 2 else 1 end;
    if p_feature='timing' then
      select coalesce(max(used_count),0) into v_used from onlyfast_private.timing_weekend_usage where user_id=p_user_id and weekend_id=v_weekend;
    else
  $usage$);
  body := replace(body,'trim(r.setup_name)=u.race_weekend_key));','trim(r.setup_name)=u.race_weekend_key)); end if;');
  body := replace(body,'v_tier=''rookie'' and not p_admin_override','(v_tier=''rookie'' or (v_release and v_tier=''sportsman'')) and not p_admin_override');
  execute body;

  body := pg_get_functiondef('public.onlyfast_finish_usage(uuid,text,uuid,uuid,jsonb)'::regprocedure);
  old_line := 'insert into public.timing_scan_usage(user_id,usage_month,used_count)';
  if length(body)-length(replace(body,old_line,''))<>length(old_line) or position('    else' in body)=0 then raise exception 'Usage completion source changed'; end if;
  body := replace(body, E'    else\n      '||old_line,$usage$
    elsif v_request.scope like 'weekend:%' then
      insert into onlyfast_private.timing_weekend_usage(user_id,weekend_id,used_count)
        values(p_user_id,substring(v_request.scope from 9)::uuid,1)
        on conflict(user_id,weekend_id) do update set used_count=onlyfast_private.timing_weekend_usage.used_count+1,updated_at=now();
    else
      insert into public.timing_scan_usage(user_id,usage_month,used_count)
  $usage$);
  if position('insert into onlyfast_private.timing_weekend_usage' in body)=0 then raise exception 'Usage completion patch did not apply'; end if;
  execute body;
end;
$patch$;
notify pgrst, 'reload schema';
commit;
