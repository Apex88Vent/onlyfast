-- Isolated Supabase PostgreSQL fixture replay. No provider calls or persisted fixtures.
create temporary table phase3f_acceptance_namespace(id integer);

create function pg_temp.phase3f_apply(uid uuid, provider text, observed timestamptz, event_name text, item jsonb)
returns void language plpgsql as $$
declare applied text;
begin
  execute format('create or replace function onlyfast_private.billing2027_now() returns timestamptz language sql stable set search_path='''' as $clock$ select %L::timestamptz $clock$',observed);
  execute 'set local role service_role';
  applied:=public.billing2027_apply_snapshot(uid,jsonb_build_object(
    'provider',provider,'environment','sandbox','observed_at',observed,'subscriptions',jsonb_build_array(item)
  ),'phase3f-hosted:'||event_name,'SYNTHETIC_FIXTURE');
  execute 'reset role';
  assert applied='applied', event_name;
end $$;

create function pg_temp.phase3f_status(uid uuid) returns jsonb language plpgsql as $$
declare billing jsonb; track_trace jsonb;
begin
  perform set_config('request.jwt.claim.sub',uid::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  billing:=public.get_onlyfast_2027_billing_status();
  track_trace:=public.get_track_trace_permission();
  execute 'reset role';
  assert billing->>'user_id'=uid::text,'Account ownership mismatch';
  return billing||jsonb_build_object('track_trace',track_trace->'can_record');
end $$;

create function pg_temp.phase3f_acceptance() returns jsonb language plpgsql as $$
declare
  apple_id constant uuid:='6109dc9b-9553-45dc-8cd6-fb1fe2e30247';
  play_id constant uuid:='5ddd8687-5c01-4bd9-8281-d61065162bb2';
  stripe_id constant uuid:='88848d42-e5c0-4945-b777-c25575c39ee5';
  promo_id constant uuid:='f10daf2f-759c-491a-ae0a-78c4fd506599';
  ids uuid[]:=array[apple_id,play_id,stripe_id,promo_id];
  start_date constant timestamptz:='2026-12-14T19:00:00Z';
  period_end constant timestamptz:='2027-01-14T19:00:00Z';
  launch constant timestamptz:='2027-01-01T08:00:00Z';
  apple jsonb; play jsonb; stripe jsonb; response jsonb;
  checks jsonb:='[]'; original_clock text; month_offset integer; renewal timestamptz;
begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe'
    or (select count(*) from auth.users where id=any(ids) and email like 'of27-%@onlyfast.app')<>4 then
    raise exception 'DEDICATED_TESTING_IDENTITIES_REQUIRED';
  end if;
  if current_setting('plpgsql.check_asserts')<>'on' then raise exception 'ASSERTIONS_REQUIRED'; end if;
  select prosrc into original_clock from pg_proc where oid='onlyfast_private.billing2027_now()'::regprocedure;
  begin
    -- Temporarily bypass the test overrides on these four dedicated users so
    -- the actual billing-derived permissions are exercised.
    update public.beta_tester_accounts set beta_features_enabled=false where user_id=any(ids);
    update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||
      '{"promo_access_level":"pro","promo_access_expires_at":"2027-02-01T00:00:00Z"}' where id=promo_id;
    insert into onlyfast_private.billing2027_products
      (id,provider,environment,app_id,store,product_id,interval,tier,legacy,enabled,duration_verified)
      values('phase3f_hosted_stripe','stripe','sandbox','acct_phase3f_fixture','stripe','price_phase3f_fixture','month','pro',true,true,true);
    apple:=jsonb_build_object('registry_id','apple_pro_sandbox','provider_key','phase3f-apple','lineage_id','phase3f-apple-original',
      'transaction_id','phase3f-apple-initial','status','active','started_at',start_date,'period_started_at',start_date,
      'expires_at',period_end,'trial_ends_at',null,'will_renew',true,'price_amount',5,'price_unit','major','currency','USD');
    play:=apple||'{"registry_id":"play_pro_sandbox","provider_key":"phase3f-play","lineage_id":"phase3f-play-original",
      "transaction_id":"phase3f-play-initial","price_amount":4.99}'::jsonb;
    stripe:=apple||'{"registry_id":"phase3f_hosted_stripe","provider_key":"sub_phase3f_fixture","lineage_id":"sub_phase3f_fixture",
      "transaction_id":null,"price_amount":500,"price_unit":"minor"}'::jsonb;

    perform pg_temp.phase3f_apply(apple_id,'revenuecat','2026-12-31T23:00:00Z','apple-before',apple);
    perform pg_temp.phase3f_apply(apple_id,'revenuecat',launch,'apple-canceled',apple||'{"will_renew":false,"lineage_id":null,"price_amount":null}'::jsonb);
    response:=pg_temp.phase3f_status(apple_id);
    assert response->>'tier'='pro' and (response->>'grandfathered')::boolean and response->'protection_ends_at'='null'
      and (response->>'track_trace')::boolean and not(response->>'will_renew')::boolean,'Cancellation retains paid-through Pro';
    checks:=checks||jsonb_build_array('Apple paid-through cancellation, full Pro and Track Trace, no end date');
    perform pg_temp.phase3f_apply(apple_id,'revenuecat','2027-01-15T08:00:00Z','apple-grace',
      apple||'{"status":"grace","expires_at":"2027-01-17T19:00:00Z","billing_retry":true}'::jsonb);
    response:=pg_temp.phase3f_status(apple_id);
    assert response->>'status'='grace' and (response->>'grandfathered')::boolean,'Verified grace retains protection';
    perform pg_temp.phase3f_apply(apple_id,'revenuecat','2027-01-18T08:00:00Z','apple-expired',
      apple||'{"status":"expired","expires_at":"2027-01-17T19:00:00Z"}'::jsonb);
    assert pg_temp.phase3f_status(apple_id)->>'tier'='unsubscribed','Apple lapse removes Pro';
    perform pg_temp.phase3f_apply(apple_id,'revenuecat','2027-01-19T08:00:00Z','apple-resubscribe',
      apple||'{"lineage_id":"phase3f-new-apple","transaction_id":"phase3f-new-apple-tx","started_at":"2027-01-19T08:00:00Z",
        "period_started_at":"2027-01-19T08:00:00Z","expires_at":"2027-02-19T08:00:00Z","price_amount":7.99}'::jsonb);
    response:=pg_temp.phase3f_status(apple_id);
    assert response->>'tier'='pro' and not(response->>'grandfathered')::boolean,'Replacement lineage does not inherit old price';
    checks:=checks||jsonb_build_array('Apple grace, expiration and independent resubscription');

    perform pg_temp.phase3f_apply(play_id,'revenuecat','2027-01-02T08:00:00Z','play-december-restore',play);
    response:=pg_temp.phase3f_status(play_id);
    assert response->>'tier'='pro' and (response->>'track_trace')::boolean and (response->>'grandfathered')::boolean,'December Play purchase restores to Pro';
    perform pg_temp.phase3f_apply(play_id,'revenuecat','2027-01-14T19:01:00Z','play-await-renewal-evidence',
      play||'{"lineage_id":null,"transaction_id":"phase3f-play-renewal","period_started_at":"2027-01-14T19:00:00Z",
        "expires_at":"2027-02-14T19:00:00Z","price_amount":null}'::jsonb);
    response:=pg_temp.phase3f_status(play_id);
    assert response->>'tier'='pro' and not(response->>'grandfathered')::boolean,'Access can continue before price evidence';
    perform pg_temp.phase3f_apply(play_id,'revenuecat','2027-01-14T19:02:00Z','play-renewal-verified',
      play||'{"transaction_id":"phase3f-play-renewal","period_started_at":"2027-01-14T19:00:00Z","expires_at":"2027-02-14T19:00:00Z"}'::jsonb);
    assert (pg_temp.phase3f_status(play_id)->>'grandfathered')::boolean,'Renewal corroboration resumes display';
    checks:=checks||jsonb_build_array('Play December restore, separate pending renewal price evidence and Pro access');

    perform pg_temp.phase3f_apply(stripe_id,'stripe','2026-12-31T23:00:00Z','stripe-before',stripe);
    perform pg_temp.phase3f_apply(stripe_id,'stripe','2027-01-10T08:00:00Z','stripe-payment-failure',
      stripe||'{"status":"expired","billing_retry":true,"expires_at":"2027-02-14T19:00:00Z"}'::jsonb);
    response:=pg_temp.phase3f_status(stripe_id);
    assert response->>'status'='grace' and (response->>'expires_at')::timestamptz=period_end,'Unpaid invoice cannot extend verified coverage';
    perform pg_temp.phase3f_apply(stripe_id,'stripe','2027-01-15T08:00:00Z','stripe-recovered',
      stripe||'{"period_started_at":"2027-01-14T19:00:00Z","expires_at":"2027-02-14T19:00:00Z"}'::jsonb);
    for month_offset in 1..12 loop
      renewal:=period_end+make_interval(months=>month_offset);
      perform pg_temp.phase3f_apply(stripe_id,'stripe',renewal,'stripe-month-'||month_offset,
        stripe||jsonb_build_object('period_started_at',renewal,'expires_at',renewal+interval '1 month'));
    end loop;
    response:=pg_temp.phase3f_status(stripe_id);
    assert response->>'tier'='pro' and (response->>'track_trace')::boolean
      and (response->>'grandfathered')::boolean and response->'protection_ends_at'='null','Continuous Pro remains protected in 2028';
    checks:=checks||jsonb_build_array('Stripe retry, verified recovery and continuing monthly protection past January 2028');

    perform pg_temp.phase3f_apply(promo_id,'revenuecat','2026-12-31T23:00:00Z','trial-before',
      apple||'{"provider_key":"phase3f-apple-trial","lineage_id":"phase3f-trial-original","transaction_id":"phase3f-trial-initial",
        "status":"trialing","price_amount":0,"trial_ends_at":"2027-01-14T19:00:00Z"}'::jsonb);
    perform pg_temp.phase3f_apply(promo_id,'revenuecat','2027-01-15T08:00:00Z','trial-after',
      apple||'{"provider_key":"phase3f-apple-trial","lineage_id":"phase3f-trial-original","transaction_id":"phase3f-trial-renewal",
        "period_started_at":"2027-01-14T19:00:00Z","expires_at":"2027-02-14T19:00:00Z","price_amount":7.99}'::jsonb);
    response:=pg_temp.phase3f_status(promo_id);
    assert response->>'tier'='pro' and response->>'protection_status'='candidate'
      and not(response->>'grandfathered')::boolean,'Trial did not prove future price';
    perform pg_temp.phase3f_apply(promo_id,'revenuecat','2027-01-15T08:01:00Z','new-sportsman',
      play||'{"registry_id":"prod01fa8df53f","provider_key":"phase3f-sportsman","lineage_id":"phase3f-sportsman-original",
        "transaction_id":"phase3f-sportsman-initial","started_at":"2027-01-15T08:00:00Z","period_started_at":"2027-01-15T08:00:00Z","expires_at":"2027-02-15T08:00:00Z"}'::jsonb);
    assert pg_temp.phase3f_status(promo_id)->>'tier'='pro','Existing gifted Pro still wins over Sportsman';
    perform pg_temp.phase3f_apply(promo_id,'revenuecat','2027-02-01T08:00:00Z','after-gift',
      play||'{"registry_id":"prod01fa8df53f","provider_key":"phase3f-sportsman","lineage_id":"phase3f-sportsman-original",
        "transaction_id":"phase3f-sportsman-initial","started_at":"2027-01-15T08:00:00Z","period_started_at":"2027-01-15T08:00:00Z","expires_at":"2027-02-15T08:00:00Z"}'::jsonb);
    response:=pg_temp.phase3f_status(promo_id);
    assert response->>'tier'='sportsman' and not(response->>'track_trace')::boolean,'Sportsman at same price does not get Track Trace';
    checks:=checks||jsonb_build_array('December trial converts to Pro with price unverified, existing Pro promo honored, distinct Sportsman permissions');

    raise exception using errcode='PZ001',message='ROLLBACK_HOSTED_BILLING_FIXTURES';
  exception when sqlstate 'PZ001' then null;
  end;
  assert (select prosrc=original_clock from pg_proc where oid='onlyfast_private.billing2027_now()'::regprocedure),'Fixture clock survived rollback';
  assert not exists(select 1 from onlyfast_private.billing2027_events where event_id like 'phase3f-hosted:%'),'Fixture events survived rollback';
  return jsonb_build_object('checks',checks,'fixtures_rolled_back',true,'provider_io',false);
end $$;

select pg_temp.phase3f_acceptance() as acceptance;
