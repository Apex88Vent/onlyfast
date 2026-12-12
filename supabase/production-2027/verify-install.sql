-- Run before enabling controls, capturing cohorts or accepting provider events.
begin read only;
select onlyfast_private.assert_billing2027_production();
do $$
begin
  if (select count(*) from onlyfast_private.billing2027_release_controls)<>8
    or exists(select 1 from onlyfast_private.billing2027_release_controls where enabled or starts_at is not null)
    or onlyfast_private.billing2027_feature_enabled('unknown_control') then
    raise exception 'BILLING2027_RELEASE_HOLD_MISMATCH';
  end if;
  if (select count(*) from onlyfast_private.billing2027_products)<>16
    or (select count(*) from onlyfast_private.billing2027_products where provider='revenuecat' and legacy and enabled)<>4
    or (select count(*) from onlyfast_private.billing2027_products where provider='revenuecat' and not legacy and enabled)<>8
    or exists(select 1 from onlyfast_private.billing2027_products where environment<>'production') then
    raise exception 'BILLING2027_PRODUCTION_REGISTRY_MISMATCH';
  end if;
  if exists(select 1 from onlyfast_private.billing2027_provider_state)
    or exists(select 1 from onlyfast_private.billing2027_events)
    or exists(select 1 from onlyfast_private.billing2027_protection)
    or exists(select 1 from onlyfast_private.billing2027_cohorts)
    or exists(select 1 from onlyfast_private.billing2027_claims)
    or exists(select 1 from onlyfast_private.billing2027_receipt_owners)
    or exists(select 1 from onlyfast_private.billing2027_streams) then
    raise exception 'BILLING2027_EXPECTED_EMPTY_LEDGER';
  end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='onlyfast_private' and c.relkind='r' and left(c.relname,12)='billing2027_' and
      (not c.relrowsecurity or has_table_privilege('anon',c.oid,'SELECT, INSERT, UPDATE, DELETE')
        or has_table_privilege('authenticated',c.oid,'SELECT, INSERT, UPDATE, DELETE')
        or has_table_privilege('service_role',c.oid,'SELECT, INSERT, UPDATE, DELETE'))) then
    raise exception 'BILLING2027_PRIVATE_TABLE_GRANTS_MISMATCH';
  end if;
  if exists(select 1 from (values ('public.billing2027_registry()'),('public.billing2027_capture_rookie_cohort()'),
      ('public.billing2027_apply_snapshot(uuid,jsonb,text,text)')) r(signature) where
    has_function_privilege('anon',r.signature,'EXECUTE') or has_function_privilege('authenticated',r.signature,'EXECUTE')
    or not has_function_privilege('service_role',r.signature,'EXECUTE')) then
    raise exception 'BILLING2027_PRIVILEGED_RPC_GRANTS_MISMATCH';
  end if;
  if has_function_privilege('anon','public.get_onlyfast_2027_billing_status()','EXECUTE')
    or not has_function_privilege('authenticated','public.get_onlyfast_2027_billing_status()','EXECUTE')
    or has_function_privilege('anon','public.get_onlyfast_2027_release_controls()','EXECUTE')
    or not has_function_privilege('authenticated','public.get_onlyfast_2027_release_controls()','EXECUTE')
    or position('billing2027_release_started()' in pg_get_functiondef('onlyfast_private.track_trace_2027(uuid,text,jsonb)'::regprocedure))=0
    or not exists(select 1 from pg_constraint where conrelid='onlyfast_private.billing2027_protection'::regclass
        and conname='billing2027_protection_term_check') then
    raise exception 'BILLING2027_STATUS_OR_PROTECTION_MISMATCH';
  end if;
end $$;
select provider,environment,store,tier,legacy,enabled,count(*) from onlyfast_private.billing2027_products group by 1,2,3,4,5,6 order by 1,2,3,4,5,6;
select count(*) as initial_factory_projections from onlyfast_private.billing2027_projection;
commit;
