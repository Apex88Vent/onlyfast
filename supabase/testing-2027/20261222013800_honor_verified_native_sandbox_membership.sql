-- Isolated QA only. TestFlight can buy 2027 plans before the public cutover.
begin;
set local lock_timeout = '5s';

do $migration$
declare
  definition text;
  old_guard text := $before$if at_time<'2027-01-01T08:00:00Z' then$before$;
  new_guard text := $after$if at_time<'2027-01-01T08:00:00Z' and not exists (
    select 1
    from onlyfast_private.billing2027_provider_state s
    join onlyfast_private.billing2027_products p on p.id=s.registry_id
    join onlyfast_private.billing2027_receipt_owners r
      on r.provider=s.provider and r.store=p.store
      and r.receipt_id=s.transaction_id and r.user_id=s.user_id
    where s.user_id=p_uid and s.provider='revenuecat'
      and p.provider='revenuecat' and p.environment='sandbox'
      and p.store in ('app_store','play_store') and p.duration_verified
      and p.enabled and not p.legacy
      and s.status in ('active','trialing','grace') and s.expires_at>at_time
  ) then$after$;
begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then
    raise exception 'ISOLATED_2027_TEST_DATABASE_REQUIRED';
  end if;

  definition := pg_get_functiondef('onlyfast_private.billing2027_tier(uuid)'::regprocedure);
  if length(definition)-length(replace(definition, old_guard, '')) <> length(old_guard) then
    raise exception 'SANDBOX_MEMBERSHIP_RESOLVER_SOURCE_DRIFT';
  end if;
  execute replace(definition, old_guard, new_guard);
end $migration$;

commit;
