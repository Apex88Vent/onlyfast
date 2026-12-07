-- Account-specific beta, testing project mfzajhnfonrfuiwxgvhe only. No production migration.
do $$ begin
 if (select project_ref from onlyfast_private.testing_2027_environment limit 1) is distinct from 'mfzajhnfonrfuiwxgvhe' then raise exception 'TESTING_PROJECT_REQUIRED'; end if;
end $$;
create table if not exists onlyfast_private.account_beta_owner (
 user_id uuid primary key check(user_id='05d41970-fc36-406a-a5ca-8ff92fd3ed8f'),
 enabled boolean not null default true, data_ready boolean not null default false,
 expires_at timestamptz not null default (now()+interval '30 days'),
 allowed_origins text[] not null default '{}', bootstrap_sha256 text not null,
 bootstrap_consumed boolean not null default false
);
alter table onlyfast_private.account_beta_owner enable row level security;
revoke all on onlyfast_private.account_beta_owner from public,anon,authenticated;
create or replace function public.account_beta_configuration() returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(b) from onlyfast_private.account_beta_owner b where b.user_id='05d41970-fc36-406a-a5ca-8ff92fd3ed8f'; $$;
revoke all on function public.account_beta_configuration() from public,anon,authenticated;
grant execute on function public.account_beta_configuration() to service_role;
create or replace function public.account_beta_consume_bootstrap(p_hash text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update onlyfast_private.account_beta_owner set bootstrap_consumed=true
 where user_id='05d41970-fc36-406a-a5ca-8ff92fd3ed8f' and bootstrap_sha256=p_hash and not bootstrap_consumed and enabled and expires_at>now();
 return found;
end $$;
revoke all on function public.account_beta_consume_bootstrap(text) from public,anon,authenticated;
grant execute on function public.account_beta_consume_bootstrap(text) to service_role;
create or replace function public.get_account_beta_access() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('allowed',coalesce((select enabled and data_ready and expires_at>now() from onlyfast_private.account_beta_owner where user_id=auth.uid()),false), 'user_id',auth.uid()); $$;
revoke all on function public.get_account_beta_access() from public,anon;
grant execute on function public.get_account_beta_access() to authenticated;
-- Preserve the existing resolver and all other testers; add revocation/expiry only for this owner.
create or replace function onlyfast_private.test_subscription_tier(p_uid uuid) returns text language sql stable security definer set search_path='' as $$
 select coalesce(b.test_subscription_tier,'team')
 from public.beta_tester_accounts b join public.user_feature_flags f on f.user_id=b.user_id
 where exists(select 1 from onlyfast_private.testing_2027_environment) and b.user_id=p_uid and b.is_test_account and b.beta_features_enabled
 and b.tester_kind='experimental' and f.feature_key='test_account_full_access' and f.enabled
 and (p_uid<>'05d41970-fc36-406a-a5ca-8ff92fd3ed8f' or exists(select 1 from onlyfast_private.account_beta_owner a where a.user_id=p_uid and a.enabled and a.expires_at>now())); $$;
