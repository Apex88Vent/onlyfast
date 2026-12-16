-- Phase 5 review artifact. Run only on the independently verified production
-- connection for thpyjvwtfvfxiufchrxn. Keep outside the bulk migration path.
begin;
set local lock_timeout = '5s';
set local search_path = '';

-- The production and testing databases share the same default database name.
-- Pin the observed production migration and existing implementation signatures.
create function onlyfast_private.assert_billing2027_production()
returns void language plpgsql set search_path = '' as $$
begin
  if to_regclass('onlyfast_private.testing_2027_environment') is not null
    or not exists(select 1 from supabase_migrations.schema_migrations
      where version='20261124222807' and name='onlyfast_2027_account_track_trace')
    or exists(select 1 from (values
      ('onlyfast_private.membership_tier(uuid)','9ed3019bbb64980a9968155750643f95'),
      ('onlyfast_private.track_trace_2027_assigned()','8a627368d0bd96fd1ebe97fff80778f2'),
      ('public.onlyfast_apply_revenuecat(uuid,jsonb,text,text,timestamptz)','5af1f04445427f0b4c8225f6c83920c4')
    ) as expected(signature,fingerprint) where (select md5(regexp_replace(replace(p.prosrc,E'\r\n',E'\n'),'[[:space:]]+',' ','g'))
      from pg_proc p where p.oid=to_regprocedure(expected.signature)) is distinct from expected.fingerprint) then
    raise exception 'ONLYFAST_PRODUCTION_CATALOG_OR_SOURCE_DRIFT';
  end if;
end $$;
revoke all on function onlyfast_private.assert_billing2027_production() from public,anon,authenticated,service_role;
select onlyfast_private.assert_billing2027_production();

create table onlyfast_private.billing2027_release_controls (
  control text primary key check (control in ('ingestion','new_product_ingestion','entitlement_enforcement',
    'purchase_ui','offering_selection','onboarding','track_trace','january_activation')),
  enabled boolean not null default false,
  starts_at timestamptz check (control='january_activation' or starts_at is null)
);
alter table onlyfast_private.billing2027_release_controls enable row level security;
revoke all on onlyfast_private.billing2027_release_controls from public,anon,authenticated,service_role;
insert into onlyfast_private.billing2027_release_controls(control) values
  ('ingestion'),('new_product_ingestion'),('entitlement_enforcement'),('purchase_ui'),
  ('offering_selection'),('onboarding'),('track_trace'),('january_activation');

create function onlyfast_private.billing2027_feature_enabled(p_control text)
returns boolean language sql stable set search_path='' as $$
  select coalesce((select enabled from onlyfast_private.billing2027_release_controls where control=p_control),false);
$$;
revoke all on function onlyfast_private.billing2027_feature_enabled(text) from public,anon,authenticated,service_role;
commit;
