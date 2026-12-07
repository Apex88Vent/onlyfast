-- Read-only before installation. Confirm the connection address is the exact
-- production ref independently in Supabase Connect before running this file.
begin read only;
set local statement_timeout='60s';
do $$
begin
  if to_regclass('onlyfast_private.testing_2027_environment') is not null
    or not exists(select 1 from supabase_migrations.schema_migrations
      where version='20261124222807' and name='onlyfast_2027_account_track_trace')
    or exists(select 1 from (values
      ('onlyfast_private.membership_tier(uuid)','9ed3019bbb64980a9968155750643f95'),
      ('onlyfast_private.track_trace_2027_assigned()','8a627368d0bd96fd1ebe97fff80778f2'),
      ('public.onlyfast_apply_revenuecat(uuid,jsonb,text,text,timestamptz)','5af1f04445427f0b4c8225f6c83920c4')
    ) expected(signature,fingerprint) where (select md5(regexp_replace(replace(p.prosrc,E'\r\n',E'\n'),'[[:space:]]+',' ','g'))
      from pg_proc p where p.oid=to_regprocedure(expected.signature)) is distinct from expected.fingerprint) then
    raise exception 'ONLYFAST_PRODUCTION_CATALOG_OR_SOURCE_DRIFT';
  end if;
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='onlyfast_private' and left(c.relname,12)='billing2027_')
    or to_regprocedure('public.get_onlyfast_2027_billing_status()') is not null then
    raise exception 'PARTIAL_OR_EXISTING_2027_INSTALL_REQUIRES_REVIEW';
  end if;
end $$;

select version,name from supabase_migrations.schema_migrations order by version;
select subscription_source,plan,status,count(*) from public.user_subscriptions group by 1,2,3 order by 1,2,3;
select count(*) as prelaunch_rookie_candidates
from auth.users u left join public.user_subscriptions s on s.user_id=u.id
where u.created_at<'2027-01-01T08:00:00Z' and onlyfast_private.membership_tier(u.id)='rookie'
  and s.stripe_subscription_id is null and s.revenuecat_product_id is null and coalesce(s.plan,'free') in ('free','rookie');
commit;
