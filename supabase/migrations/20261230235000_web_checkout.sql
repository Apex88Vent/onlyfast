-- Only server-verified Stripe records can grant web access.
create table onlyfast_private.web2027_attempts (
 id uuid primary key default gen_random_uuid(),
 uid uuid not null references auth.users(id) on delete cascade,
 product text not null references onlyfast_private.billing2027_products(id),
 trial_days integer not null check(trial_days in (0,14,30)),
 created_at timestamptz not null default now(),
 session_id text unique, customer_id text, subscription_id text unique,
 closed boolean not null default false
);
create unique index web2027_one_open on onlyfast_private.web2027_attempts(uid) where not closed;
create index web2027_user on onlyfast_private.web2027_attempts(uid,created_at desc);
alter table onlyfast_private.web2027_attempts enable row level security;
revoke all on onlyfast_private.web2027_attempts from public,anon,authenticated;

create table onlyfast_private.web2027_config(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into onlyfast_private.web2027_config default values;
alter table onlyfast_private.web2027_config enable row level security;
revoke all on onlyfast_private.web2027_config from public,anon,authenticated;

insert into onlyfast_private.billing2027_products(id,provider,environment,app_id,store,product_id,base_plan,interval,tier,legacy,enabled,intro_days,duration_verified) values
 ('stripe2027_sportsman','stripe','production','acct_1TZK26GEWZrPYXmK','stripe','price_1UsWYWGEWZrPYXmKblWaOvIO','','month','sportsman',false,true,0,true),
 ('stripe2027_pro_month','stripe','production','acct_1TZK26GEWZrPYXmK','stripe','price_1UsWYfGEWZrPYXmK3umyOGUX','','month','pro',false,true,14,true),
 ('stripe2027_pro_year','stripe','production','acct_1TZK26GEWZrPYXmK','stripe','price_1UsWYiGEWZrPYXmKoOXNCJxg','','year','pro',false,true,14,true),
 ('stripe2027_factory','stripe','production','acct_1TZK26GEWZrPYXmK','stripe','price_1UsWYcGEWZrPYXmK51A03u3i','','month','factory',false,true,0,true);

create function public.web2027_action(u uuid, op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a onlyfast_private.web2027_attempts%rowtype; p onlyfast_private.billing2027_products%rowtype;
 eligible boolean; days int; running boolean; info jsonb;
begin
 if u is null then raise exception 'missing account'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,27));
 select enabled into running from onlyfast_private.web2027_config;
 if op='portal' then
   select * into a from onlyfast_private.web2027_attempts where uid=u and customer_id is not null order by created_at desc limit 1;
   return jsonb_build_object('customer',a.customer_id);
 end if;
 if op in ('bind','close') then
   select * into strict a from onlyfast_private.web2027_attempts where uid=u and id=(args->>'attempt')::uuid for update;
   if op='bind' then
     if a.closed or (a.session_id is not null and a.session_id is distinct from args->>'session') then raise exception 'session changed'; end if;
     update onlyfast_private.web2027_attempts set session_id=args->>'session' where id=a.id;
   elsif a.subscription_id is null and a.session_id=args->>'session' then
     update onlyfast_private.web2027_attempts set closed=true where id=a.id;
   end if;
   return '{}';
 end if;
 if op='current' then
   select * into a from onlyfast_private.web2027_attempts where uid=u order by created_at desc limit 1;
   return jsonb_build_object('session',a.session_id,'attempt',a.id,'subscription',a.subscription_id);
 end if;
 if op not in ('start','options') then raise exception 'invalid action'; end if;
 if running is not true or not onlyfast_private.billing2027_feature_enabled('purchase_ui')
    or onlyfast_private.billing2027_tier(u) not in ('unsubscribed','rookie')
    or exists(select 1 from public.beta_tester_accounts where user_id=u and is_test_account)
    or exists(select 1 from public.user_subscriptions where user_id=u and stripe_status in ('active','trialing','past_due'))
    then return '{"enabled":false}'; end if;
 eligible:=not exists(select 1 from onlyfast_private.billing2027_provider_state where user_id=u)
   and not exists(select 1 from public.user_subscriptions where user_id=u and (stripe_subscription_id is not null or revenuecat_product_id is not null))
   and not exists(select 1 from onlyfast_private.web2027_attempts where uid=u and subscription_id is not null);
 info:=jsonb_build_object('enabled',true,'eligible',eligible,'promo',eligible and now()<'2027-02-01 08:00Z'::timestamptz);
 if op='options' then return info; end if;
 select * into strict p from onlyfast_private.billing2027_products where id=args->>'product' and provider='stripe' and not legacy and enabled and environment='production';
 days:=case when eligible then p.intro_days else 0 end;
 if coalesce(args->>'code','')<>'' then
    if not (info->>'promo')::boolean or p.id<>'stripe2027_pro_month' or args->>'code'<>'TULSA2027' then return '{"error":"code"}'; end if;
    days:=30;
 end if;
 if (args->>'days')::int is distinct from days then return '{"error":"terms"}'; end if;
 select * into a from onlyfast_private.web2027_attempts where uid=u and not closed for update;
 if found and a.session_id is null and a.created_at<now()-interval '5 minutes' then
    update onlyfast_private.web2027_attempts set closed=true where id=a.id; a.id:=null;
 end if;
 if a.id is null then
    insert into onlyfast_private.web2027_attempts(uid,product,trial_days) values(u,p.id,days) returning * into a;
 elsif a.product<>p.id or a.trial_days<>days then return '{"error":"open"}'; end if;
 return info||jsonb_build_object('attempt',a.id,'session',a.session_id,'price',p.product_id,'days',days);
end $$;
revoke all on function public.web2027_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.web2027_action(uuid,text,jsonb) to service_role;

-- The Edge handler retrieves the current subscription from Stripe, even for delayed webhooks.
create function public.web2027_apply(payload jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare a onlyfast_private.web2027_attempts%rowtype; p onlyfast_private.billing2027_products%rowtype;
 sub text:=payload->>'subscription'; cust text:=payload->>'customer'; st text:=payload->>'status';
 obs timestamptz:=(payload->>'observed_at')::timestamptz; ev text:=payload->>'event';
 started timestamptz:=(payload->>'started_at')::timestamptz; expires timestamptz:=(payload->>'expires_at')::timestamptz;
 initial boolean; evidence jsonb;
begin
 select * into strict a from onlyfast_private.web2027_attempts where id=(payload->>'attempt')::uuid for update;
 select * into strict p from onlyfast_private.billing2027_products where id=a.product and product_id=payload->>'price' and provider='stripe' and not legacy and enabled;
 if a.session_id is null or (a.closed and a.subscription_id is null)
   or (a.subscription_id is not null and (sub is distinct from a.subscription_id or cust is distinct from a.customer_id))
   or sub is null or cust is null or st not in ('active','trialing','expired') then raise exception 'web identity mismatch'; end if;
 if exists(select from onlyfast_private.billing2027_events where provider='stripe' and event_id=ev and user_id=a.uid) then return 'duplicate'; end if;
 if exists(select from onlyfast_private.billing2027_provider_state where user_id=a.uid and provider='stripe' and provider_key=sub and observed_at>=obs) then return 'older'; end if;
 initial:=a.subscription_id is null;
 update onlyfast_private.web2027_attempts set closed=true,customer_id=cust,subscription_id=sub where id=a.id;
 insert into onlyfast_private.billing2027_provider_state(user_id,provider,provider_key,registry_id,lineage_id,transaction_id,status,started_at,expires_at,trial_ends_at,will_renew,price_amount,price_unit,currency,observed_at)
 values(a.uid,'stripe',sub,p.id,sub,sub,st,started,expires,(payload->>'trial_end')::timestamptz,(payload->>'renews')::boolean,(payload->>'amount')::numeric/100,'major','USD',obs)
 on conflict(user_id,provider,provider_key) do update set status=excluded.status,expires_at=excluded.expires_at,trial_ends_at=excluded.trial_ends_at,will_renew=excluded.will_renew,observed_at=excluded.observed_at;
 evidence:=jsonb_build_object('registry_id',p.id,'status',st,'started_at',started,'expires_at',expires,'provider_key',sub);
 insert into onlyfast_private.billing2027_events(provider,event_id,user_id,event_type,observed_at,processed_at,outcome,evidence)
 values('stripe',ev,a.uid,case when initial and st<>'expired' then 'INITIAL_PURCHASE' else 'STRIPE_SYNC' end,obs,now(),'applied',jsonb_build_object('verified_subscriptions',jsonb_build_array(evidence)));
 return 'applied';
end $$;
revoke all on function public.web2027_apply(jsonb) from public,anon,authenticated;
grant execute on function public.web2027_apply(jsonb) to service_role;
