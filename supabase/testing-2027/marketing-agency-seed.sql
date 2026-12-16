-- Run as a database operator on the isolated testing project after Auth Admin creates the account.
-- All venues, results, telemetry, and setup records below are synthetic.
begin;

do $$
declare
  demo_user uuid;
  fixture record;
  past_event uuid;
  future_event uuid;
  weekend uuid;
  setup_id uuid;
  trace_id uuid;
  track_id uuid;
  starts_at timestamptz;
  setup_fields jsonb;
  setup_prefix constant text := 'onlyfast-agency-demo:';
begin
  if public.get_onlyfast_2027_environment()->>'project_ref' is distinct from 'mfzajhnfonrfuiwxgvhe' then
    raise exception 'ONLYFAST_TESTING_PROJECT_REQUIRED';
  end if;
  select id into strict demo_user from auth.users
  where lower(email) = 's2s@test.com' and role = 'authenticated' and email_confirmed_at is not null;

  insert into public.beta_feature_definitions (feature_key, description, maturity_stage)
  values ('marketing_agency_demo', 'Sign-in for the 2027 marketing demonstration app', 'experimental')
  on conflict (feature_key) do nothing;
  insert into public.beta_tester_accounts (user_id, is_test_account, beta_features_enabled, tester_kind, test_subscription_tier)
  values (demo_user, true, true, 'experimental', 'factory')
  on conflict (user_id) do update set
    is_test_account = true, beta_features_enabled = true, tester_kind = 'experimental', test_subscription_tier = 'factory';
  insert into public.user_feature_flags (user_id, feature_key, enabled)
  values (demo_user, 'test_account_full_access', true), (demo_user, 'marketing_agency_demo', true)
  on conflict (user_id, feature_key) do update set enabled = excluded.enabled;

  insert into public.user_subscriptions (user_id, active_racing_discipline, active_race_class, onboarding_step)
  values (demo_user, 'dirt_oval', 'Winged Sprint Cars', 'complete')
  on conflict (user_id) do nothing;

  for fixture in select * from (values
    ('dirt_oval', 'Winged Sprint Cars', 'Cedar Flats Speedway', date '2026-11-21', date '2026-12-12', '4.11', 52.5, 12.5, 10.5, 36.02, -95.98, 100.0, 48.0, 410, 12642, 3, 1),
    ('pavement_oval', 'Pavement Late Model', 'Granite State Motorplex', date '2026-11-22', date '2026-12-13', '5.16', 51.8, 23.5, 18.0, 35.42, -80.67, 120.0, 64.0, 590, 15987, 7, 3),
    ('road_course', 'Winged Open-Wheel Formula', 'Juniper Ridge Circuit', date '2026-11-28', date '2026-12-19', '3.90', 50.2, 20.5, 19.5, 30.14, -97.64, 465.0, 180.0, 2820, 79168, 8, 5)
  ) f(discipline, car, track, race_on, next_on, gear, weight, rf, lr, lat, lng, radius_x, radius_y, meters, lap_ms, start_pos, finish_pos)
  loop
    past_event := md5(setup_prefix || demo_user || fixture.discipline || ':schedule:past')::uuid;
    future_event := md5(setup_prefix || demo_user || fixture.discipline || ':schedule:future')::uuid;
    weekend := md5(setup_prefix || demo_user || fixture.discipline || ':weekend')::uuid;
    setup_id := md5(setup_prefix || demo_user || fixture.discipline || ':main')::uuid;
    trace_id := md5(setup_prefix || demo_user || fixture.discipline || ':trace')::uuid;
    track_id := md5(setup_prefix || demo_user || fixture.discipline || ':track')::uuid;
    starts_at := fixture.race_on + time '21:30' at time zone 'UTC';
    setup_fields := jsonb_build_object('onlyfast_setup_library_v1', jsonb_build_object(
      'version', 1, 'race_class', fixture.car, 'values', jsonb_build_object(
        'session_track', fixture.track, 'cross_weight', fixture.weight::text,
        'rf_cold_pressure', fixture.rf::text, 'lr_cold_pressure', fixture.lr::text,
        'final_drive_ratio', fixture.gear)));

    insert into public.race_schedule (id, user_id, race_date, track, organization, race_class, finishing_position)
    values (past_event, demo_user, fixture.race_on, fixture.track, 'OnlyFast Demo Series', fixture.car, fixture.finish_pos::text),
           (future_event, demo_user, fixture.next_on, fixture.track, 'OnlyFast Demo Series', fixture.car, null)
    on conflict (id) do nothing;
    insert into onlyfast_private.setup_weekends (id, user_id, event_key, created_at)
    values (weekend, demo_user, 'schedule|' || past_event, starts_at)
    on conflict (id) do nothing;
    insert into onlyfast_private.setup_weekend_aliases (user_id, alias, weekend_id)
    values (demo_user, 'schedule|' || past_event, weekend),
           (demo_user, 'event|' || lower(fixture.car) || '|' || lower(fixture.track) || '|' || fixture.race_on, weekend)
    on conflict (user_id, alias) do nothing;

    insert into public.race_setups
      (id, user_id, setup_type, setup_name, race_class, gear_ratio, cross_weight, rf_pressure, lr_pressure, notes, custom_fields)
    values (md5(setup_prefix || demo_user || fixture.discipline || ':base')::uuid, demo_user, 'base_template',
      'Demo · ' || fixture.car || ' baseline', fixture.car, fixture.gear, fixture.weight, fixture.rf, fixture.lr,
      'Synthetic baseline. Record tire pressures cold and recheck immediately after a timed run.', setup_fields)
    on conflict (id) do nothing;

    insert into public.race_setups
      (id, user_id, setup_type, setup_name, track_name, race_date, race_class, race_schedule_id, race_weekend_id,
       session_label, session_order, gear_ratio, cross_weight, rf_pressure, lr_pressure, track_condition, notes, created_at, custom_fields)
    values
      (md5(setup_prefix || demo_user || fixture.discipline || ':heat')::uuid, demo_user, 'heat',
       'Demo · ' || fixture.track, fixture.track, fixture.race_on, fixture.car, past_event, weekend,
       'Heat', 2, fixture.gear, fixture.weight, fixture.rf, fixture.lr, 'Dry',
       'Synthetic race session. Driver reported a slight push at entry. Check corner entry before making a second change.', starts_at - interval '1 hour', setup_fields),
      (setup_id, demo_user, 'main',
       'Demo · ' || fixture.track, fixture.track, fixture.race_on, fixture.car, past_event, weekend,
       'Main', 3, fixture.gear, fixture.weight, fixture.rf - 0.5, fixture.lr, 'Dry',
       'Synthetic race session. Compare the linked Track Trace laps with the heat-run notes and the front tire-pressure change.', starts_at,
       jsonb_set(setup_fields, '{onlyfast_setup_library_v1,values,rf_cold_pressure}', to_jsonb((fixture.rf - 0.5)::text)))
    on conflict (id) do nothing;

    update public.race_setups
    set timing_data = jsonb_build_object(
      'session_id', setup_id, 'source', 'screenshot_scan', 'scanned_at', starts_at,
      'fastest_lap_time', to_char(fixture.lap_ms / 1000.0,'FM990.000'), 'fastest_lap_on_lap', 2,
      'slowest_lap_time', to_char((fixture.lap_ms + 423) / 1000.0,'FM990.000'),
      'average_lap_time', to_char((fixture.lap_ms + 197) / 1000.0,'FM990.000'),
      'starting_position', fixture.start_pos, 'finishing_position', fixture.finish_pos,
      'positions_gained_lost', fixture.start_pos - fixture.finish_pos,
      'raw_text','SYNTHETIC DEMO DATA. Example result prepared for the OnlyFast campaign.',
      'scan_model','synthetic demo',
      'screenshots', jsonb_build_array(jsonb_build_object('file_name','demo-timing-sheet.png','status','success')),
      'lap_times', (select jsonb_agg(jsonb_build_object('lap', lap, 'session_id', setup_id, 'time',
        to_char((fixture.lap_ms + (array[423,0,168])[lap]) / 1000.0,'FM990.000')) order by lap)
        from generate_series(1,3) lap))
    where id = setup_id and user_id = demo_user and timing_data is null;

    insert into public.onlylaps_track_maps
      (id, user_id, name, track_name, area_key, center_lat, center_lng, center_latitude, center_longitude,
       bbox, track_type, track_length_meters, estimated_length_meters, publication_status, is_open_route, notes)
    values (track_id, demo_user, 'Demo · ' || fixture.track, 'Demo · ' || fixture.track,
      'demo-' || fixture.discipline, fixture.lat, fixture.lng, fixture.lat, fixture.lng,
      jsonb_build_object('south',fixture.lat-0.01,'north',fixture.lat+0.01,'west',fixture.lng-0.01,'east',fixture.lng+0.01),
      fixture.discipline, fixture.meters, fixture.meters, 'private', false, 'Fictional course with synthetic GPS data.')
    on conflict (id) do nothing;

    insert into public.onlylaps_timing_sessions
      (id, user_id, track_map_id, name, session_name, vehicle_name, session_type, started_at, ended_at, created_at, notes, device_info)
    values
      (trace_id, demo_user, track_id, 'Demo · ' || fixture.track || ' Main', 'Demo · ' || fixture.track || ' Main',
       fixture.car, 'race', starts_at, starts_at + (3 * fixture.lap_ms + 591) * interval '1 millisecond', starts_at,
       'Three synthetic laps. Linked to the main-event setup and timing scan.', '{"source":"synthetic_marketing_demo"}')
    on conflict (id) do nothing;
    insert into public.onlyfast_onlylaps_session_links
      (user_id, onlyfast_session_id, onlylaps_session_id, link_method, match_confidence)
    values (demo_user, setup_id, trace_id, 'track_trace', 1)
    on conflict (onlyfast_session_id, onlylaps_session_id) do nothing;

    insert into public.onlylaps_lap_times
      (id, user_id, timing_session_id, track_map_id, lap_number, started_at, ended_at, duration_ms,
       is_best, is_valid, average_speed, max_speed, max_lateral_g, max_braking_g)
    select md5(trace_id::text || ':lap:' || lap)::uuid, demo_user, trace_id, track_id, lap,
      starts_at + elapsed * interval '1 millisecond', starts_at + (elapsed + duration) * interval '1 millisecond', duration,
      lap = 2, true, fixture.meters * 1000.0 / duration, fixture.meters * 1240.0 / duration, 1.25, 0.88
    from (values (1,0,fixture.lap_ms+423), (2,fixture.lap_ms+423,fixture.lap_ms),
                 (3,2*fixture.lap_ms+423,fixture.lap_ms+168)) as l(lap,elapsed,duration)
    on conflict (id) do nothing;

    if not exists (select 1 from public.onlylaps_telemetry_samples where user_id = demo_user and timing_session_id = trace_id) then
      insert into public.onlylaps_telemetry_samples
        (user_id, timing_session_id, recorded_at, elapsed_ms, latitude, longitude, accuracy_meters,
         speed_mps, heading_degrees, g_force_lateral, g_force_longitudinal, raw)
      select demo_user, trace_id, starts_at + t * interval '1 millisecond', t,
        fixture.lat + fixture.radius_y * sin(angle) * (1 + 0.04 * l.lap * sin(angle)) / 111000.0,
        fixture.lng + fixture.radius_x * (cos(angle) + case when fixture.discipline = 'road_course' then 0.22 * sin(3 * angle) else 0 end)
          / (111000.0 * cos(radians(fixture.lat))),
        2.8, fixture.meters * 1000.0 / fixture.lap_ms * (1.0 + 0.22 * cos(2 * angle + l.lap * 0.06)),
        mod((90 + degrees(angle))::numeric, 360), 0.62 - 0.45*cos(2*angle), -0.68*sin(2*angle),
        '{"source":"synthetic_marketing_demo"}'
      from (values (1,0,fixture.lap_ms+423), (2,fixture.lap_ms+423,fixture.lap_ms),
                   (3,2*fixture.lap_ms+423,fixture.lap_ms+168)) as l(lap,elapsed,duration)
      cross join lateral (select l.elapsed + (l.duration * sample / 120) as t,
        2 * pi() * sample / 120 as angle from generate_series(0,119) sample) s;
    end if;

    insert into public.onlylaps_session_analysis (id, session_id, user_id, summary_text, summary_json, analysis_version)
    values (md5(trace_id::text || ':summary')::uuid, trace_id, demo_user,
      'Synthetic demonstration. Lap 2 was the fastest of three. Compare entry speed and line across laps before attributing the improvement to the setup.',
      jsonb_build_object('demo',true,'best_lap',2,'fastest_lap_ms',fixture.lap_ms,'positions_gained',fixture.start_pos-fixture.finish_pos), 'marketing_demo_v1')
    on conflict (id) do nothing;
  end loop;
end $$;

commit;
