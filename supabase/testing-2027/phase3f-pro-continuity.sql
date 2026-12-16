-- Forward-only 2027 sandbox migration. Apply after Phase 3B and Phase 3E.
begin;
do $$ begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe'
    or to_regprocedure('public.billing2027_apply_native_snapshot(uuid,jsonb,text,text,jsonb)') is null then
    raise exception 'ISOLATED_PHASE3E_REQUIRED';
  end if;
end $$;

alter table onlyfast_private.billing2027_protection
  alter column ends_at drop not null,
  drop constraint billing2027_protection_check,
  add column observed_eligible_at timestamptz,
  add column verified_through timestamptz;
-- Historical sandbox evidence used an account-level cohort. Require fresh
-- subscription-level evidence before making a continuous-price claim.
update onlyfast_private.billing2027_protection
set ends_at=null, status=case when status='protected' then 'candidate' else status end
where legacy_plan='pro';
alter table onlyfast_private.billing2027_protection add constraint billing2027_protection_term_check check (
  starts_at='2027-01-01T08:00:00Z' and
  ((legacy_plan='pro' and ends_at is null) or
   (legacy_plan='teams' and ends_at is not distinct from '2028-01-01T08:00:00Z'::timestamptz))
);

-- Called only inside the existing service-only, account-locked snapshot apply.
-- This ledger never grants a tier or changes a provider subscription.
create function onlyfast_private.billing2027_record_pro_continuity(
  p_uid uuid, p onlyfast_private.billing2027_products, item jsonb, obs timestamptz, at_time timestamptz
) returns void language plpgsql set search_path='' as $$
declare cutoff constant timestamptz:='2027-01-01T08:00:00Z';
  prior onlyfast_private.billing2027_protection%rowtype;
  sub_key text:=item->>'provider_key'; lineage text:=nullif(item->>'lineage_id','');
  observed_status text:=item->>'status';
  began_at timestamptz:=(item->>'started_at')::timestamptz;
  period_start timestamptz:=(item->>'period_started_at')::timestamptz;
  covered_until timestamptz:=(item->>'expires_at')::timestamptz;
  amount numeric:=(item->>'price_amount')::numeric;
  currency_code text:=item->>'currency'; unit_name text:=item->>'price_unit';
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

  if (observed_status='trialing' and p.provider<>'stripe') or amount is null or amount<=0 or currency_code is null then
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
  -- A later charge cannot invent the prelaunch renewal price. A Stripe
  -- recurring Price gives its base terms even during a free trial.
  capture_price:=amount is not null and witnessed_at is not null
    and (obs<cutoff or (period_start<cutoff and covered_until>cutoff)) is true;
  next_status:=case
    when prior.status='review_required'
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
    jsonb_build_object('registry_id',p.id,'observed_at',obs),witnessed_at,
    greatest(prior.verified_through,case when lineage is not null then covered_until end),at_time)
  on conflict(user_id,provider,provider_key) do update set
    product_id=excluded.product_id,lineage_id=excluded.lineage_id,price_amount=excluded.price_amount,price_unit=excluded.price_unit,
    currency=excluded.currency,status=excluded.status,observed_eligible_at=excluded.observed_eligible_at,
    verified_through=excluded.verified_through,evidence=excluded.evidence,updated_at=excluded.updated_at
  where billing2027_protection.legacy_plan='pro';
end $$;
revoke all on function onlyfast_private.billing2027_record_pro_continuity(uuid,onlyfast_private.billing2027_products,jsonb,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;

-- Amend the installed functions without reinstalling Phase 3B or changing
-- their grants. Abort if the reviewed source boundaries have drifted.
do $migration$
declare target record; definition text;
begin
  for target in select * from (values
    ('public.billing2027_apply_snapshot(uuid,jsonb,text,text)',
     $a$    -- No client request can write this record; only provider-verifying handlers call the RPC.$a$,
     $b$    -- A past-due Stripe invoice can advance the provider's current-period
    -- end before it is paid. Only carry forward our previous verified access.
    if prov='stripe' and item->>'status'='expired' and item->>'billing_retry'='true' then
      item:=coalesce((
        select (item-'period_started_at')||jsonb_build_object('status','grace','expires_at',s.expires_at)
        from onlyfast_private.billing2027_provider_state s
        where s.user_id=p_uid and s.provider=prov and s.provider_key=item->>'provider_key'
          and s.registry_id=p.id and s.lineage_id=item->>'lineage_id'
          and s.status in ('active','grace') and s.expires_at>at_time
      ),item);
    end if;
    perform onlyfast_private.billing2027_record_pro_continuity(p_uid,p,item,obs,at_time);
    -- No client request can write this record; only provider-verifying handlers call the RPC.$b$),
    ('public.billing2027_apply_snapshot(uuid,jsonb,text,text)',
     $a$if p.legacy and (item->>'started_at')::timestamptz<$a$,
     $b$if p.legacy and p.tier<>'pro' and (item->>'started_at')::timestamptz<$b$),
    ('public.billing2027_apply_snapshot(uuid,jsonb,text,text)',
     $a$where g.user_id=p_uid and g.provider=prov and not exists($a$,
     $b$where g.user_id=p_uid and g.provider=prov and g.legacy_plan<>'pro' and not exists($b$),
    ('onlyfast_private.billing2027_status()',
     $a$select * into pr from onlyfast_private.billing2027_protection where user_id=uid order by updated_at desc limit 1;$a$,
     $b$select g.*, (g.status='protected' and at_time>=g.starts_at and (g.ends_at is null or at_time<g.ends_at)
      and (g.legacy_plan<>'pro' or g.verified_through>at_time)
      and s.expires_at>at_time and s.status in ('active','trialing','grace')
      and p.legacy and p.enabled and (p.tier=case when g.legacy_plan='pro' then 'pro' else 'factory' end)
      and p.product_id=g.product_id and s.lineage_id=g.lineage_id) is true as verified
    into pr from onlyfast_private.billing2027_protection g
      left join onlyfast_private.billing2027_provider_state s using(user_id,provider,provider_key)
      left join onlyfast_private.billing2027_products p on p.id=s.registry_id
    where g.user_id=uid order by verified desc,g.updated_at desc,g.provider,g.provider_key limit 1;$b$),
    ('onlyfast_private.billing2027_status()',
     $a$'grandfathered',coalesce(pr.status='protected' and at_time>=pr.starts_at and at_time<pr.ends_at
      and exists(select 1 from onlyfast_private.billing2027_provider_state s where s.user_id=uid and s.provider=pr.provider
        and s.provider_key=pr.provider_key and s.status in ('active','trialing','grace') and s.expires_at>at_time),false),$a$,
     $b$'grandfathered',coalesce(pr.verified,false),$b$)
  ) as edits(signature,before,after)
  loop
    definition:=replace(pg_get_functiondef(target.signature::regprocedure),E'\r\n',E'\n');
    if length(definition)-length(replace(definition,target.before,''))<>length(target.before) then
      raise exception 'BILLING2027_SOURCE_DRIFT: %',target.signature;
    end if;
    execute replace(definition,target.before,target.after);
  end loop;
end $migration$;
commit;
