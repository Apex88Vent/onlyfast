create table onlyfast_private.signup_signals (
 user_id uuid references auth.users(id) on delete cascade,
 signal text not null check(signal in ('rc_match','sdk','plans','purchase','continue')),
 primary key(user_id,signal)
);
alter table onlyfast_private.signup_signals enable row level security;
revoke all on onlyfast_private.signup_signals from public,anon,authenticated;
create function public.of_signup_signal(expected_user uuid,stage text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid()=expected_user and stage in ('sdk','plans','purchase','continue') then
 insert into onlyfast_private.signup_signals values(expected_user,stage) on conflict do nothing;
 end if;
end$$;
revoke all on function public.of_signup_signal(uuid,text) from public,anon;
grant execute on function public.of_signup_signal(uuid,text) to authenticated;
create function public.of_home_request() returns void language sql security definer set search_path='' as $$
 insert into onlyfast_private.marketing_counts as c(bucket,source,campaign,metric)
 values(date_trunc('hour',now()),'All','All','Request')
 on conflict(bucket,source,campaign,metric) do update set hits=c.hits+1
$$;
revoke all on function public.of_home_request() from public,anon,authenticated;
grant execute on function public.of_home_request() to service_role;
create or replace function public.of_owner_report(first_day date,last_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 tz constant text := 'America/Los_Angeles';
 a timestamptz := first_day::timestamp at time zone tz;
 b timestamptz := (last_day+1)::timestamp at time zone tz;
 output jsonb;
begin
 if not public.of_is_owner() then raise insufficient_privilege; end if;
 if not isfinite(first_day) or not isfinite(last_day) or first_day is null or last_day is null or last_day<first_day or last_day-first_day>365 or last_day>(now() at time zone tz)::date then raise exception 'Invalid dates'; end if;
 with accounts as (
 select id,created_at from auth.users u where deleted_at is null and email_confirmed_at is not null
 and not exists(select 1 from public.beta_tester_accounts t where t.user_id=u.id and t.is_test_account)
 ), signups as (
 select a1.id, s.onboarding_step step,
 exists(select from onlyfast_private.billing2027_cohorts c where c.user_id=a1.id and c.cohort='rookie' and c.eligible) rookie,
 array(select signal from onlyfast_private.signup_signals g where g.user_id=a1.id) signals,
 exists(select from public.revenuecat_webhook_events e where e.user_id=a1.id) rc_event,
 exists(select from onlyfast_private.billing2027_provider_state p where p.user_id=a1.id and p.status='active' and p.expires_at>now()) paid,
 exists(select from onlyfast_private.billing2027_events e cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') v where e.user_id=a1.id and v->>'status'='trialing') trial
 from accounts a1 left join public.user_subscriptions s on s.user_id=a1.id where a1.created_at>=a and a1.created_at<b
 ), activity as (
 select user_id,updated_at t,'Setup notebook' feature from public.race_setups
 union all select user_id,created_at,'Track Trace' from public.onlylaps_timing_sessions
 union all select user_id,updated_at,'Schedule' from public.race_schedule
 union all select user_id,updated_at,'Parts reference' from public.parts_reference
 union all select user_id,updated_at,'Setup Assist' from public.setup_assist_usage where used_count>0
 union all select user_id,updated_at,'Timing scans' from public.timing_scan_usage where used_count>0
 ), used as (select activity.* from activity join accounts on id=user_id where t>=a and t<b),
 traffic as (select * from onlyfast_private.marketing_counts where bucket>=a and bucket<b),
 billing as (
 select s.user_id,s.status,s.will_renew, (case when p.legacy then 'Legacy ' else '' end)||initcap(p.tier::text)||' / '||p.interval as plan,
 p.store,case when s.currency='USD' and s.price_unit='major' and s.price_amount>0 and p.interval in ('month','year')
 then s.price_amount::numeric/(case when p.interval='year' then 12 else 1 end) end monthly
 from onlyfast_private.billing2027_provider_state s join onlyfast_private.billing2027_products p on p.id=s.registry_id
 join accounts on accounts.id=s.user_id where s.expires_at>now() and s.status in ('active','trialing') and p.environment='production'
 ), events as (
 select event_type,user_id from public.revenuecat_webhook_events join accounts on accounts.id=user_id where event_at>=a and event_at<b
 ), series as (
 select to_char(bucket at time zone tz,case when last_day=first_day then 'HH24:00' else 'YYYY-MM-DD' end) stamp,sum(hits) n from traffic where metric='Request' group by 1
 ), trials as (
 select distinct e.user_id,v->>'lineage_id' chain from onlyfast_private.billing2027_events e join accounts on accounts.id=e.user_id
 cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') v
 where e.observed_at>=a and e.observed_at<b and e.event_type='INITIAL_PURCHASE' and v->>'status'='trialing'
 )
 select jsonb_build_object(
 'funnel',(select jsonb_build_object(
 'Registered',count(*),
 'Reached plan step',count(*) filter(where step in ('plan','complete')),
 'Completed onboarding',count(*) filter(where step='complete'),
 'Rookie eligible',count(*) filter(where rookie),
 'RevenueCat match or event',count(*) filter(where rc_event or 'rc_match'=any(signals)),
 'Native SDK identified',count(*) filter(where 'sdk'=any(signals)),
 'Trial recorded',count(*) filter(where trial),
 'Paid now',count(*) filter(where paid),
 'Plan screen shown',count(*) filter(where 'plans'=any(signals)),
 'Tapped purchase',count(*) filter(where 'purchase'=any(signals)),
 'Continued with access',count(*) filter(where 'continue'=any(signals))
 ) from signups),
 'progress',(select jsonb_object_agg(stage,n) from (select coalesce(step,'Not started') stage,count(*) n from signups group by 1) grouped),
 'accounts',(select count(*) from accounts),
 'newAccounts',(select count(*) from accounts where created_at>=a and created_at<b),
 'users',(select count(distinct user_id) from used),
 'features',(select jsonb_object_agg(feature,n) from (select feature,count(distinct user_id) n from used group by 1)x),
 'classes',(select jsonb_object_agg(label,n) from (select race_class label,count(distinct user_id) n from public.race_setups join accounts on accounts.id=user_id where updated_at>=a and updated_at<b and race_class is not null group by 1 having count(distinct user_id)>=3 order by 2 desc limit 8)x),
 'metrics',(select jsonb_object_agg(metric,n) from (select metric,sum(hits) n from traffic group by 1)x),
 'sources',(select jsonb_object_agg(source,n) from (select source,sum(hits) n from traffic where metric='Visit' group by 1)x),
 'tulsa',(select jsonb_object_agg(metric,n) from (select metric,sum(hits) n from traffic where campaign='Tulsa' group by 1)x),
 'series',(select jsonb_object_agg(stamp,n) from series),
 'since',(select min(bucket) from onlyfast_private.marketing_counts where metric='Request'),
 'paid',(select count(*) from billing where status='active'),
 'trials',(select count(*) from billing where status='trialing'),
 'starts',(select count(*) from trials),
 'converted',(select count(*) from trials t where exists(select 1 from onlyfast_private.billing2027_events e cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') v where e.user_id=t.user_id and e.observed_at>=a and e.observed_at<b and v->>'lineage_id'=t.chain and v->>'status'='active')),
 'nonrenewing',(select count(*) from billing where will_renew=false),
 'monthly',(select round(sum(monthly),2) from billing where status='active'),
 'unknown',(select count(*) from billing where status='active' and monthly is null),
 'plans',(select jsonb_object_agg(plan,n) from (select plan,count(*) n from billing where status='active' group by 1)x),
 'stores',(select jsonb_object_agg(store,n) from (select store,count(*) n from billing where status='active' and store is not null group by 1)x),
 'events',(select jsonb_object_agg(event_type,n) from (select event_type,count(*) n from events group by 1)x)
 ) into output;
 return output;
end $$;
revoke all on function public.of_owner_report(date,date) from public,anon;
grant execute on function public.of_owner_report(date,date) to authenticated;
notify pgrst,'reload schema';