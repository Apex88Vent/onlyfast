-- Independent, fail-closed diagnostics. No triggers or writes on billing tables.
create table onlyfast_private.checkout_diagnostics_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  started_at timestamptz
);
insert into onlyfast_private.checkout_diagnostics_control default values;
create table onlyfast_private.checkout_faults (
  bucket timestamptz not null,
  device text not null check (device in ('android','ios','web')),
  category text not null check (category in ('plans_error','preflight_error','catalog_error','store_error','verification_error','timeout')),
  hits integer not null default 1,
  primary key (bucket,device,category)
);
create table onlyfast_private.checkout_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_at timestamptz not null default now(),
  stage text not null check (stage in ('view','select','attempt','sent','pending','cancelled','returned','existing')),
  device text not null check (device in ('android','ios','web')),
  plan text check (plan in ('sportsman','pro_month','pro_year','factory')),
  attempt uuid,
  check ((stage='view')=(plan is null) and (stage in ('view','select'))=(attempt is null)),
  unique(user_id,attempt,stage)
);
create index checkout_events_time on onlyfast_private.checkout_events(logged_at);
create index checkout_events_user_time on onlyfast_private.checkout_events(user_id,logged_at);
alter table onlyfast_private.checkout_events enable row level security;
alter table onlyfast_private.checkout_faults enable row level security;
alter table onlyfast_private.checkout_diagnostics_control enable row level security;
revoke all on onlyfast_private.checkout_events, onlyfast_private.checkout_faults, onlyfast_private.checkout_diagnostics_control from public, anon, authenticated;

create function public.of_checkout_fault(category text, device text) returns void
language plpgsql security definer set search_path='' set lock_timeout='150ms' as $$
begin
  if auth.uid() is null or not exists(select 1 from onlyfast_private.checkout_diagnostics_control where enabled)
     or exists(select 1 from public.beta_tester_accounts where user_id=auth.uid() and is_test_account)
     then return; end if;
  insert into onlyfast_private.checkout_faults as f(bucket,device,category)
  values(date_bin('15 minutes',now(),timestamptz '2000-01-01 00:00Z'),$2,$1)
  on conflict on constraint checkout_faults_pkey do update set hits=f.hits+1 where f.hits<10000;
end $$;

create function public.of_checkout_event(expected_user uuid,event_stage text,device text,package_key text,attempt_id uuid)
returns void language plpgsql security definer set search_path='' set lock_timeout='150ms' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from expected_user
     or not exists(select 1 from onlyfast_private.checkout_diagnostics_control where enabled)
     or exists(select 1 from public.beta_tester_accounts where user_id=expected_user and is_test_account)
     then return; end if;
  if (select count(*) from onlyfast_private.checkout_events where user_id=expected_user and logged_at>now()-interval '1 minute') >= 60 then return; end if;
  insert into onlyfast_private.checkout_events(user_id,stage,device,plan,attempt)
  values(expected_user,event_stage,$3,package_key,attempt_id) on conflict do nothing;
end $$;

create function public.of_checkout_report(first_day date,last_day date) returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='4s' as $$
declare
  a timestamptz := first_day::timestamp at time zone 'America/Los_Angeles';
  b timestamptz := (last_day+1)::timestamp at time zone 'America/Los_Angeles';
  result jsonb;
begin
  if public.of_is_owner() is not true then raise insufficient_privilege; end if;
  if a is null or b is null or not isfinite(a) or not isfinite(b) or last_day<first_day
    or last_day-first_day>365 or last_day>(now() at time zone 'America/Los_Angeles')::date then raise exception 'Invalid dates'; end if;
  with accounts as (
    select u.id,u.created_at from auth.users u where u.deleted_at is null and u.email_confirmed_at is not null
      and not exists(select 1 from public.beta_tester_accounts t where t.user_id=u.id and t.is_test_account)
  ), signups as (
    select u.id,s.onboarding_step step from accounts u left join public.user_subscriptions s on s.user_id=u.id
    where u.created_at>=a and u.created_at<b
  ), confirmed as (
    select distinct e.user_id from onlyfast_private.billing2027_events e
    cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') v
    join onlyfast_private.billing2027_products p on p.id=v->>'registry_id' and p.environment='production'
    where e.outcome='applied' and v->>'status' in ('trialing','active')
      and (v->>'started_at')::timestamptz >= a and (v->>'started_at')::timestamptz < b
  ), activity as (
    select e.* from onlyfast_private.checkout_events e join accounts u on u.id=e.user_id
    where logged_at>=a and logged_at<b
  ), totals as (
    select stage,count(distinct user_id) n from activity group by stage
  ), checks as (
    select distinct e.user_id from onlyfast_private.billing2027_events e
    where e.event_type='AUTHENTICATED_SYNC' and e.outcome='applied' and e.processed_at>=a and e.processed_at<b
  )
  select jsonb_build_object(
    'enabled',c.enabled,'since',c.started_at,
    'registered',(select count(*) from signups),
    'discipline',(select count(*) from signups where step in ('vehicle','plan','complete')),
    'classSelected',(select count(*) from signups where step in ('plan','complete')),
    'completed',(select count(*) from signups where step='complete'),
    'activated',(select count(*) from signups s join confirmed k on k.user_id=s.id),
    'synced',(select count(*) from signups s join checks k on k.user_id=s.id),
    'actions',coalesce((select jsonb_object_agg(stage,n) from totals),'{}'::jsonb),
    'recent',coalesce((select jsonb_agg(to_jsonb(r) order by r.logged_at desc) from
      (select logged_at,stage,device,plan from activity where stage<>'view' order by logged_at desc limit 30) r),'[]'::jsonb),
    'faults',coalesce((select jsonb_agg(to_jsonb(f) order by f.bucket desc) from
      (select bucket,device,category,hits from onlyfast_private.checkout_faults where bucket>=a and bucket<b order by bucket desc limit 30) f),'[]'::jsonb),
    'faultTotals',coalesce((select jsonb_object_agg(device,n) from (select device,sum(hits) n from onlyfast_private.checkout_faults where bucket>=a and bucket<b group by device) t),'{}'::jsonb)
  ) into result from onlyfast_private.checkout_diagnostics_control c;
  return result;
end $$;

revoke all on function public.of_checkout_fault(text,text),public.of_checkout_event(uuid,text,text,text,uuid),public.of_checkout_report(date,date) from public, anon, authenticated;
grant execute on function public.of_checkout_fault(text,text),public.of_checkout_event(uuid,text,text,text,uuid),public.of_checkout_report(date,date) to authenticated;
-- Keep the independent switch off until the dashboard is deployed and checked.
select cron.schedule('onlyfast-checkout-diagnostics-retention','17 9 * * *',$job$
  delete from onlyfast_private.checkout_events where logged_at < now()-interval '30 days';
  delete from onlyfast_private.checkout_faults where bucket < now()-interval '30 days';
$job$);
