-- Extend only the anonymous fault category allowlist.
set local lock_timeout = '2s';
alter table onlyfast_private.checkout_faults
  drop constraint checkout_faults_category_check,
  add constraint checkout_faults_category_check check (category in (
    'plans_error','preflight_error','catalog_error','store_error',
    'verification_error','timeout','unavailable_error'
  ));
