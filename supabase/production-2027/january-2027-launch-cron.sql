-- Apply only after the production read-only rehearsal and scheduler-secret check.
-- The existing final Rookie capture job is separate and stays scheduled.
begin;
set local lock_timeout = '5s';
select onlyfast_private.assert_billing2027_production();
create extension if not exists pg_net with schema extensions;

do $check$
begin
  if current_setting('cron.timezone') not in ('GMT', 'UTC')
    or clock_timestamp() >= timestamptz '2027-01-01 07:45:00+00'
    or not exists (select 1 from vault.secrets where name='onlyfast_2027_launch_authorization')
    or not exists (select 1 from cron.job where jobname='onlyfast-2027-final-rookie-capture' and active)
    or to_regprocedure('public.billing2027_launch_worker(text,uuid,text)') is null
    or (select phase from onlyfast_private.billing2027_launch_state) <> 'pending'
    or exists (select 1 from onlyfast_private.billing2027_release_controls where control <> 'ingestion' and enabled) then
    raise exception 'JANUARY_CRON_PREREQUISITES_NOT_MET';
  end if;
end;
$check$;

select cron.schedule('onlyfast-2027-final-legacy-reconcile', '45 7 1 1 *', $job$
  select net.http_post(
    url := 'https://thpyjvwtfvfxiufchrxn.supabase.co/functions/v1/billing-2027-launch',
    body := '{"mode":"prelaunch-reconcile"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','Authorization',secret.decrypted_secret),
    timeout_milliseconds := 120000
  )
  from vault.decrypted_secrets as secret
  where secret.name='onlyfast_2027_launch_authorization'
    and clock_timestamp() >= timestamptz '2027-01-01 07:45:00+00'
    and clock_timestamp() < timestamptz '2027-01-01 08:00:00+00';
$job$);

select cron.schedule('onlyfast-2027-activation', '* 8 1 1 *', $job$
  select net.http_post(
    url := 'https://thpyjvwtfvfxiufchrxn.supabase.co/functions/v1/billing-2027-launch',
    body := '{"mode":"scheduled"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','Authorization',secret.decrypted_secret),
    timeout_milliseconds := 120000
  )
  from vault.decrypted_secrets as secret
  where secret.name='onlyfast_2027_launch_authorization'
    and clock_timestamp() >= timestamptz '2027-01-01 08:00:00+00'
    and clock_timestamp() < timestamptz '2027-01-01 09:00:00+00';
$job$);
commit;
