-- Extend the installed continuity rules without reapplying prior migrations.
begin;
set local lock_timeout='5s';
select onlyfast_private.assert_billing2027_production();

-- Keep verified regional renewal prices. Amounts represent hundredths of the
-- original currency; they never convert currencies or assign a catalog price.
alter table onlyfast_private.billing2027_verified_trial_terms
  drop constraint billing2027_verified_trial_terms_check3,
  drop constraint billing2027_verified_trial_terms_currency_check,
  add constraint billing2027_verified_trial_terms_amount_check
    check (registry_id in ('apple_pro_production','play_pro_production') and monthly_cents>0),
  add constraint billing2027_verified_trial_terms_currency_check check (currency ~ '^[A-Z]{3}$');

CREATE OR REPLACE FUNCTION onlyfast_private.billing2027_record_pro_continuity(p_uid uuid, p onlyfast_private.billing2027_products, item jsonb, obs timestamp with time zone, at_time timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cutoff constant timestamptz:='2027-01-01T08:00:00Z';
  prior onlyfast_private.billing2027_protection%rowtype;
  sub_key text:=item->>'provider_key'; lineage text:=nullif(item->>'lineage_id','');
  observed_status text:=item->>'status';
  began_at timestamptz:=(item->>'started_at')::timestamptz;
  period_start timestamptz:=(item->>'period_started_at')::timestamptz;
  covered_until timestamptz:=(item->>'expires_at')::timestamptz;
  amount numeric:=(item->>'price_amount')::numeric;
  currency_code text:=item->>'currency'; unit_name text:=item->>'price_unit';
  terms onlyfast_private.billing2027_verified_trial_terms%rowtype;
  conversion_ok boolean:=false;
  matching_trial boolean:=false;
  witnessed_at timestamptz; next_status text; capture_price boolean;
begin
  select * into prior from onlyfast_private.billing2027_protection g
  where g.user_id=p_uid and g.provider=p.provider and g.provider_key=sub_key and g.legacy_plan='pro';

  -- A verified new prelaunch subscription can qualify on its own terms.
  -- Never carry a former lineage's price to a new one on the same native SKU.
  if prior.user_id is not null and lineage is not null and lineage is distinct from prior.lineage_id
    and observed_status in ('active','trialing','grace') and covered_until>at_time
    and (obs<cutoff or (period_start=began_at and period_start<cutoff and covered_until>cutoff)) then
    prior:=null;
  end if;
  if not (p.legacy and p.tier='pro') or began_at>=cutoff or observed_status='refunded'
    or (observed_status='expired' and covered_until<=at_time and item->>'billing_retry' is distinct from 'true')
    or (prior.lineage_id is not null and lineage is not null and lineage<>prior.lineage_id) then
    update onlyfast_private.billing2027_protection set status='lapsed',updated_at=at_time
    where user_id=p_uid and provider=p.provider and provider_key=sub_key and legacy_plan='pro' and status<>'lapsed';
    return;
  end if;
  if prior.status='lapsed' or observed_status not in ('active','trialing','grace') or covered_until<=at_time then
    return;
  end if;
  if period_start is not null and (period_start<began_at or period_start>=covered_until or period_start>obs) then
    period_start:=null;
  end if;

  if observed_status='trialing' or amount is null or amount<=0 or currency_code is null then
    amount:=null;
    currency_code:=null;
  end if;
  -- A verified current period that spans launch also covers a legitimate
  -- December purchase first seen on restore after launch. Older purchases
  -- with only post-launch periods require provider history reconciliation.
  witnessed_at:=coalesce(prior.observed_eligible_at,
    case when coalesce(prior.lineage_id,lineage) is not null then
      case when obs<cutoff then obs when period_start<cutoff and covered_until>cutoff then period_start end
    end);
  -- The stores renew the same unchanged legacy plan. A matched first paid
  -- conversion can establish the actual charge without imputing a trial price.
  if observed_status='active' and amount>0 and lineage is not null
    and period_start>=cutoff and began_at<cutoff and prior.price_amount is null
    and item->>'confirmed_trial_conversion'='true' and p.provider='revenuecat'
    and p.environment='production' and p.enabled and p.interval='month'
    and ((p.id='apple_pro_production' and p.store='app_store' and p.product_id='app.onlyfast.pro.monthly')
      or (p.id='play_pro_production' and p.store='play_store' and p.product_id='pro:pro')) then
    select t.* into terms from onlyfast_private.billing2027_verified_trial_terms t
    where t.registry_id=p.id and t.user_id=p_uid and t.lineage_id=lineage;
    select exists(
      select 1 from onlyfast_private.billing2027_events e
      cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') j
      where e.user_id=p_uid and e.provider=p.provider and e.outcome='applied'
        and e.event_type='INITIAL_PURCHASE'
        and j->>'registry_id'=p.id and j->>'provider_key'=sub_key
        and j->>'status'='trialing' and j->>'lineage_id'=lineage
        and j->>'transaction_id'<>item->>'transaction_id'
        and (j->>'started_at')::timestamptz=began_at
        and (j->>'trial_ends_at')::timestamptz=period_start
        and e.observed_at>=began_at and e.observed_at<period_start
        and exists(select 1 from onlyfast_private.billing2027_receipt_owners r
          where r.provider=p.provider and r.store=p.store
            and r.receipt_id=j->>'transaction_id' and r.user_id=p_uid)
        and exists(select 1 from onlyfast_private.billing2027_receipt_owners r
          where r.provider=p.provider and r.store=p.store
            and r.receipt_id='lineage:'||lineage and r.user_id=p_uid)
        and (terms.user_id is null or (terms.trial_transaction=j->>'transaction_id'
          and terms.enrolled_at=began_at and terms.trial_end=period_start))
    ) into matching_trial;
    conversion_ok:=matching_trial and unit_name='major'
      and (case when terms.user_id is not null
        then terms.monthly_cents=amount*100 and currency_code=terms.currency
        -- RevenueCat's country is a location hint, never a storefront or price.
        -- A dollar charge inconsistent with the advertised US rate merits review.
        when item->>'reported_country_code'='US' and currency_code='USD'
        then amount=case p.store when 'app_store' then 5.00 else 4.99 end
        else true end) is true;
    if conversion_ok then witnessed_at:=began_at; end if;
  end if;
  -- A later charge cannot establish the prelaunch renewal price.
  capture_price:=conversion_ok or amount is not null and witnessed_at is not null
    and (obs<cutoff or (period_start<cutoff and covered_until>cutoff)) is true;
  next_status:=case
    when ((terms.user_id is not null or matching_trial) and not conversion_ok) or prior.status='review_required'
      or prior.verified_through<period_start
      or (prior.price_amount is not null and amount is not null and
        (prior.price_amount,prior.price_unit,prior.currency) is distinct from (amount,unit_name,currency_code))
      then 'review_required'
    when at_time>=cutoff and witnessed_at is not null
      and coalesce(prior.lineage_id,lineage) is not null
      and coalesce(prior.price_amount,case when capture_price then amount end)>0
      and coalesce(prior.currency,case when capture_price then currency_code end) is not null then 'protected'
    else 'candidate'
  end;

  insert into onlyfast_private.billing2027_protection
    (user_id,provider,provider_key,legacy_plan,product_id,lineage_id,price_amount,price_unit,currency,
     ends_at,status,evidence,observed_eligible_at,verified_through,updated_at)
  values (p_uid,p.provider,sub_key,'pro',p.product_id,coalesce(prior.lineage_id,lineage),
    coalesce(prior.price_amount,case when capture_price then amount end),
    case when prior.price_amount is not null then prior.price_unit else unit_name end,
    coalesce(prior.currency,case when capture_price then currency_code end),null,next_status,
    coalesce(prior.evidence,'{}'::jsonb) || jsonb_build_object('registry_id',p.id,'observed_at',obs)
      || case when conversion_ok then jsonb_build_object('price_evidence',
        case when terms.user_id is null then 'first_paid_legacy_conversion' else 'verified_trial_terms_and_conversion' end)
        else '{}'::jsonb end,witnessed_at,
    greatest(prior.verified_through,case when lineage is not null then covered_until end),at_time)
  on conflict(user_id,provider,provider_key) do update set
    product_id=excluded.product_id,lineage_id=excluded.lineage_id,price_amount=excluded.price_amount,price_unit=excluded.price_unit,
    currency=excluded.currency,status=excluded.status,observed_eligible_at=excluded.observed_eligible_at,
    verified_through=excluded.verified_through,evidence=excluded.evidence,updated_at=excluded.updated_at
  where billing2027_protection.legacy_plan='pro';
end $function$
;

-- Save Apple-signed terms only after the existing apply path has bound the
-- original transaction and ledger event to the authenticated account.
create or replace function public.billing2027_record_apple_trial_terms(
  p_uid uuid, p_event_id text, p_terms jsonb
) returns boolean language plpgsql security definer set search_path='' as $terms$
declare
  enrollment timestamptz:=(p_terms->>'enrolled_at')::timestamptz;
  ends timestamptz:=(p_terms->>'trial_end')::timestamptz;
  lineage text:=p_terms->>'lineage_id';
  receipt text:=p_terms->>'trial_transaction';
begin
  if not onlyfast_private.billing2027_feature_enabled('ingestion') then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text,0));
  if lineage is null or receipt is distinct from lineage
    or not exists (
      select 1 from onlyfast_private.billing2027_events e
      cross join lateral jsonb_array_elements(e.evidence->'verified_subscriptions') j
      where e.provider='revenuecat' and e.user_id=p_uid and e.event_id=p_event_id
        and e.event_type='INITIAL_PURCHASE' and e.outcome='applied'
        and e.observed_at>=enrollment and e.observed_at<ends
        and j->>'registry_id'='apple_pro_production' and j->>'status'='trialing'
        and j->>'lineage_id'=lineage and j->>'transaction_id'=receipt
        and (j->>'started_at')::timestamptz=enrollment
        and (j->>'trial_ends_at')::timestamptz=ends
    ) or 2<>(select count(*) from onlyfast_private.billing2027_receipt_owners r
      where r.provider='revenuecat' and r.store='app_store' and r.user_id=p_uid
        and r.receipt_id in (receipt,'lineage:'||lineage)) then
    return false;
  end if;
  insert into onlyfast_private.billing2027_verified_trial_terms
    (user_id, registry_id, lineage_id, trial_transaction, enrolled_at, trial_end, accepted_at,
      currency, monthly_cents, store_sha256, revenuecat_sha256)
    values(p_uid,'apple_pro_production',lineage,receipt,enrollment,ends,enrollment,
      p_terms->>'currency',(p_terms->>'monthly_cents')::integer,
      p_terms->>'store_sha256',p_terms->>'revenuecat_sha256')
    on conflict do nothing;
  return exists(select 1 from onlyfast_private.billing2027_verified_trial_terms t
    where t.user_id=p_uid and t.registry_id='apple_pro_production' and t.lineage_id=lineage
      and t.trial_transaction=receipt and t.enrolled_at=enrollment and t.trial_end=ends
      and t.currency=p_terms->>'currency' and t.monthly_cents=(p_terms->>'monthly_cents')::integer);
end
$terms$;
revoke all on function public.billing2027_record_apple_trial_terms(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.billing2027_record_apple_trial_terms(uuid,text,jsonb) to service_role;

commit;
