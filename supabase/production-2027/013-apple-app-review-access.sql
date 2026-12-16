begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();

-- Operational grants are bound to the existing App Store Connect demo account.
-- They expire after review and never alter the release controls or billing ledger.
create table onlyfast_private.billing2027_apple_review_account (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table onlyfast_private.billing2027_apple_review_account enable row level security;
revoke all on onlyfast_private.billing2027_apple_review_account from public, anon, authenticated, service_role;

create function public.get_onlyfast_apple_review_access()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from onlyfast_private.billing2027_apple_review_account a
    where a.user_id = (select auth.uid()) and a.expires_at > now()
      and not exists (
        select 1 from onlyfast_private.billing2027_release_controls c
        where c.control <> 'ingestion' and c.enabled
      )
      and not exists (
        select 1 from public.user_subscriptions s
        where s.user_id = a.user_id
          and (s.revenuecat_product_id is not null
            or (s.stripe_subscription_id is not null and s.status is distinct from 'canceled'))
      )
      and not exists (
        select 1 from onlyfast_private.billing2027_provider_state s where s.user_id = a.user_id
      )
  );
$$;
revoke all on function public.get_onlyfast_apple_review_access() from public, anon, authenticated, service_role;
grant execute on function public.get_onlyfast_apple_review_access() to authenticated;
commit;
