-- Run before and after on the same target. Export only the count and aggregate
-- fingerprint. Concurrent legitimate changes require an attributable audit.
begin isolation level repeatable read read only;
set local time zone 'UTC';
set local statement_timeout='120s';
with row_hashes as (
  select 'auth.users' as relation, md5(to_jsonb(t)::text) as fingerprint from auth.users t
  union all select 'public.user_subscriptions', md5(to_jsonb(t)::text) from public.user_subscriptions t
  union all select 'public.revenuecat_webhook_events', md5(to_jsonb(t)::text) from public.revenuecat_webhook_events t
  union all select 'public.race_setups', md5(to_jsonb(t)::text) from public.race_setups t
  union all select 'public.race_schedule', md5(to_jsonb(t)::text) from public.race_schedule t
  union all select 'public.shared_setups', md5(to_jsonb(t)::text) from public.shared_setups t
  union all select 'public.parts_reference', md5(to_jsonb(t)::text) from public.parts_reference t
  union all select 'public.timing_scan_usage', md5(to_jsonb(t)::text) from public.timing_scan_usage t
  union all select 'public.setup_assist_usage', md5(to_jsonb(t)::text) from public.setup_assist_usage t
  union all select 'onlyfast_private.setup_weekends', md5(to_jsonb(t)::text) from onlyfast_private.setup_weekends t
  union all select 'onlyfast_private.usage_requests', md5(to_jsonb(t)::text) from onlyfast_private.usage_requests t
  union all select 'public.onlyfast_onlylaps_session_links', md5(to_jsonb(t)::text) from public.onlyfast_onlylaps_session_links t
  union all select 'public.onlylaps_timing_sessions', md5(to_jsonb(t)::text) from public.onlylaps_timing_sessions t
  union all select 'public.onlylaps_track_maps', md5(to_jsonb(t)::text) from public.onlylaps_track_maps t
  union all select 'public.onlylaps_lap_times', md5(to_jsonb(t)::text) from public.onlylaps_lap_times t
  union all select 'public.onlylaps_lap_sector_times', md5(to_jsonb(t)::text) from public.onlylaps_lap_sector_times t
  union all select 'public.onlylaps_telemetry_samples', md5(to_jsonb(t)::text) from public.onlylaps_telemetry_samples t
  union all select 'public.onlylaps_session_analysis', md5(to_jsonb(t)::text) from public.onlylaps_session_analysis t
  union all select 'public.onlylaps_telemetry_shares', md5(to_jsonb(t)::text) from public.onlylaps_telemetry_shares t
  union all select 'public.onlylaps_my_tracks', md5(to_jsonb(t)::text) from public.onlylaps_my_tracks t
  union all select 'public.onlylaps_sensor_calibrations', md5(to_jsonb(t)::text) from public.onlylaps_sensor_calibrations t
  union all select 'public.onlylaps_track_sector_defaults', md5(to_jsonb(t)::text) from public.onlylaps_track_sector_defaults t
  union all select 'public.onlylaps_user_track_sectors', md5(to_jsonb(t)::text) from public.onlylaps_user_track_sectors t
), tables(relation) as (
  values ('auth.users'),('public.user_subscriptions'),('public.revenuecat_webhook_events'),
    ('public.race_setups'),('public.race_schedule'),('public.shared_setups'),('public.parts_reference'),
    ('public.timing_scan_usage'),('public.setup_assist_usage'),('onlyfast_private.setup_weekends'),('onlyfast_private.usage_requests'),
    ('public.onlyfast_onlylaps_session_links'),('public.onlylaps_timing_sessions'),('public.onlylaps_track_maps'),
    ('public.onlylaps_lap_times'),('public.onlylaps_lap_sector_times'),('public.onlylaps_telemetry_samples'),
    ('public.onlylaps_session_analysis'),('public.onlylaps_telemetry_shares'),('public.onlylaps_my_tracks'),
    ('public.onlylaps_sensor_calibrations'),('public.onlylaps_track_sector_defaults'),('public.onlylaps_user_track_sectors')
)
select relation,count(fingerprint) as row_count,md5(coalesce(string_agg(fingerprint,'' order by fingerprint),'')) as rows_md5
from tables left join row_hashes using(relation) group by relation order by relation;
commit;
