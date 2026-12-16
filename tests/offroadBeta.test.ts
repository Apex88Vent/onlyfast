import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBetaAccessSnapshot, CLOSED_BETA_ACCESS } from '../src/lib/betaFeatures.ts';
import { CLASS_10, ENABLED_OFFROAD_CLASSES, OFFROAD_CLASSES, OFFROAD_FEEDBACK_KEY, TROPHY_TRUCK } from '../src/lib/offroadRally.ts';
import { canAccessSetupClass, getDisciplineSetupClasses } from '../src/lib/setupLibraryAccess.ts';
import { buildLibraryCustomFields, libraryFieldsFromRow, SETUP_LIBRARY_KEY } from '../src/lib/setupLibraryStorage.ts';
import { OFFROAD_SETUP_TEMPLATES, offroadSetupSections, TERRAIN_OPTIONS } from '../src/lib/offroadSetupSchemas.ts';
import { calculateOffroadWeights } from '../src/lib/offroadSetupValues.ts';
import { buildOffroadSetupAssistInput } from '../src/lib/offroadSetupAssistInput.ts';
import { buildRaceSetupChoices } from '../src/lib/raceSetupResolution.ts';
import { createNewRaceWeekendSessions } from '../src/lib/raceWeekendSessions.ts';
import { captureStageSample, summarizeStage } from '../src/features/track-trace/stageRecording.ts';
import { emptyMotionTelemetry } from '../src/features/track-trace/circuit/telemetryMath.ts';
import {
  EMPTY_TERRAIN_ASSESSMENT, nextTerrainRating, OFFROAD_TERRAINS, OFFROAD_TERRAIN_FEEDBACK_KEY, offroadStageFeedbackValues,
  readOffroadTerrainFeedback, TERRAIN_RATING_ORDER, writeOffroadTerrainFeedback,
} from '../src/lib/offroadTerrainFeedback.ts';

const account = { user_id: 'synthetic', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' } as const;
const fullAccess = { feature_key: 'test_account_full_access', enabled: true };
const beta = buildBetaAccessSnapshot(account, [fullAccess, { feature_key: 'offroad_rally_beta', enabled: true }]);

test('Offroad/Rally shows 28 classes and gates its two setup sheets with a dedicated beta flag', () => {
  assert.equal(OFFROAD_CLASSES.length, 28);
  assert.equal(new Set(OFFROAD_CLASSES).size, 28);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', CLOSED_BETA_ACCESS), []);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', buildBetaAccessSnapshot(account, [fullAccess])), []);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', beta), [TROPHY_TRUCK, CLASS_10]);
  for (const car of OFFROAD_CLASSES) assert.equal(canAccessSetupClass(car, beta), car === TROPHY_TRUCK || car === CLASS_10);
});

test('each stage snapshot reopens its own feedback and other disciplines retain their defaults', () => {
  assert.deepEqual(createNewRaceWeekendSessions(TROPHY_TRUCK).map(stage => stage.label), ['Stage 1', 'Stage 2', 'Stage 3']);
  assert.deepEqual(createNewRaceWeekendSessions(CLASS_10).map(stage => stage.label), ['Stage 1', 'Stage 2', 'Stage 3']);
  assert.deepEqual(createNewRaceWeekendSessions('Modified').map(stage => stage.label), ['Hot Laps', 'Heat', 'Main Event']);
  assert.deepEqual(createNewRaceWeekendSessions('road_gt3').map(stage => stage.label), ['Practice', 'Qualifying', 'Race']);
  const fields = ['Stage 1 feedback', 'Stage 2 feedback'].map(value => buildLibraryCustomFields(TROPHY_TRUCK, { [OFFROAD_FEEDBACK_KEY]: value }));
  assert.deepEqual(fields.map(custom_fields => libraryFieldsFromRow({ race_class: TROPHY_TRUCK, custom_fields })[OFFROAD_FEEDBACK_KEY]), ['Stage 1 feedback', 'Stage 2 feedback']);
});

test('both complete sheets start blank and every configured field round-trips independently', () => {
  for (const race_class of ENABLED_OFFROAD_CLASSES) {
    const fields = offroadSetupSections(race_class).flatMap(section => section.fields);
    assert.ok(fields.length > 140);
    assert.equal(new Set(fields.map(field => field.key)).size, fields.length);
    const blank = buildLibraryCustomFields(race_class, {})[SETUP_LIBRARY_KEY] as { values: Record<string, string> };
    assert.ok(Object.values(blank.values).every(value => value === ''));
    const state = Object.fromEntries(fields.map((field, index) => [field.key, ['0', '-1.25', '3/4', 'N/A'][index % 4]]));
    const reopened = libraryFieldsFromRow({ race_class, custom_fields: buildLibraryCustomFields(race_class, state) });
    for (const field of fields) assert.equal(reopened[field.key], state[field.key], field.key);
  }
  const truck = OFFROAD_SETUP_TEMPLATES[TROPHY_TRUCK].sections.flatMap(section => section.fields);
  const buggy = OFFROAD_SETUP_TEMPLATES[CLASS_10].sections.flatMap(section => section.fields);
  const keys = (list: typeof truck) => new Set(list.map(field => field.key));
  for (const key of ['offroad_pinion_angle', 'offroad_lower_arm_length', 'offroad_transmission_pressure', 'offroad_differential_pump_on']) {
    assert.ok(keys(truck).has(key));
    assert.ok(!keys(buggy).has(key));
  }
  for (const key of ['offroad_lr_cv_plunge_full_bump', 'offroad_rr_cv_angle_full_droop', 'offroad_transaxle_model', 'offroad_gear_5']) {
    assert.ok(keys(buggy).has(key));
    assert.ok(!keys(truck).has(key));
  }
  assert.ok(!keys(buggy).has('offroad_lf_rebound_2'));
  assert.ok(keys(truck).has('offroad_lf_rebound_2'));
  assert.ok(keys(buggy).has('offroad_lr_rebound_2'));
  assert.equal(TERRAIN_OPTIONS.length, 10);
});

test('weight distribution uses RF + LR and keeps manually measured aggregates', () => {
  const state = { offroad_lf_weight: '500 1/2', offroad_rf_weight: '600', offroad_lr_weight: '700', offroad_rr_weight: '800', offroad_total_weight: '2700' };
  const weights = calculateOffroadWeights(state);
  assert.equal(weights.offroad_total_weight, '2600.5');
  assert.equal(weights.offroad_cross_pct, '49.99');
  assert.equal(weights.offroad_left_weight, '1200.5');
  assert.equal(weights.offroad_right_weight, '1400');
  assert.deepEqual(calculateOffroadWeights({ ...state, offroad_rr_weight: 'N/A' }), {});
  const saved = buildLibraryCustomFields(CLASS_10, state);
  assert.equal(libraryFieldsFromRow({ race_class: CLASS_10, custom_fields: saved }).offroad_total_weight, '2700');
  assert.equal(calculateOffroadWeights({ ...state, offroad_rr_weight: '0' }).offroad_total_weight, '1800.5');
});

test('terrain ratings follow the course order and explicit unassessed state', () => {
  assert.deepEqual(OFFROAD_TERRAINS.map(terrain => terrain.id), ['sand_whoops', 'hardpack', 'g_outs', 'graded_road', 'silt', 'rock_wash', 'technical']);
  assert.deepEqual(TERRAIN_RATING_ORDER.map(nextTerrainRating), ['good', 'needs_improvement', 'poor', 'not_set']);
  assert.equal(writeOffroadTerrainFeedback({ hardpack: EMPTY_TERRAIN_ASSESSMENT }), '');
  assert.deepEqual(readOffroadTerrainFeedback('old free text'), {});
  const stored = readOffroadTerrainFeedback(JSON.stringify({
    rock_wash: { rating: 'poor', complaints: [
      { symptom: 'Harshness', context: { speed: 'High', area: 'Front', condition: 'Braking' } },
      { symptom: 'Harshness' }, { symptom: 'Porpoising' },
      { symptom: 'Other', context: { speed: 'invalid', area: 'Unknown' } },
    ], notes: ' Sharp hit at low speed. ' },
    silt: { rating: 'bad-enum', complaints: [{ symptom: 'Loss of momentum' }], notes: 3 },
    unreal_terrain: { rating: 'good' },
  }));
  assert.deepEqual(stored, {
    silt: { rating: 'not_set', complaints: [{ symptom: 'Loss of momentum' }], notes: '' },
    rock_wash: { rating: 'poor', complaints: [
      { symptom: 'Harshness', context: { speed: 'High', area: 'Front', condition: 'Braking' } },
      { symptom: 'Other', context: { area: 'Unknown' } },
    ], notes: ' Sharp hit at low speed. ' },
  });
});

test('terrain feedback round-trips per class and stage while older notes and setup values stay intact', () => {
  const sand = { rating: 'poor', complaints: [{ symptom: 'Rear bucking' }], notes: 'Rear skipped' } as const;
  const terrainValue = writeOffroadTerrainFeedback({ sand_whoops: { ...sand, complaints: [...sand.complaints] } });
  for (const race_class of ENABLED_OFFROAD_CLASSES) {
    const old = buildLibraryCustomFields(race_class, { [OFFROAD_FEEDBACK_KEY]: 'A previously saved report', offroad_lf_static_camber: '-1.25' });
    delete (old[SETUP_LIBRARY_KEY] as { values: Record<string, string> }).values[OFFROAD_TERRAIN_FEEDBACK_KEY];
    const loaded = libraryFieldsFromRow({ race_class, custom_fields: old });
    assert.equal(loaded[OFFROAD_FEEDBACK_KEY], 'A previously saved report');
    assert.equal(loaded[OFFROAD_TERRAIN_FEEDBACK_KEY], undefined);

    const stageOne = { ...loaded, [OFFROAD_TERRAIN_FEEDBACK_KEY]: terrainValue };
    const stageTwo = { ...stageOne, ...offroadStageFeedbackValues({ [OFFROAD_FEEDBACK_KEY]: 'Stage 2 report' }) };
    assert.equal(offroadStageFeedbackValues(stageOne)[OFFROAD_TERRAIN_FEEDBACK_KEY], terrainValue);
    const slots = [stageOne, stageTwo, {}].map(state => libraryFieldsFromRow({ race_class, custom_fields: buildLibraryCustomFields(race_class, state) }));
    assert.deepEqual(slots.map(values => values[OFFROAD_TERRAIN_FEEDBACK_KEY]), [terrainValue, '', '']);
    assert.deepEqual(slots.map(values => values[OFFROAD_FEEDBACK_KEY]), ['A previously saved report', 'Stage 2 report', '']);
    assert.equal(slots[0].offroad_lf_static_camber, '-1.25');
    assert.equal(libraryFieldsFromRow({ race_class: race_class === CLASS_10 ? TROPHY_TRUCK : CLASS_10,
      custom_fields: buildLibraryCustomFields(race_class, stageOne),
    })[OFFROAD_TERRAIN_FEEDBACK_KEY], undefined);
  }
});

test('the same event keeps class-specific stage rows and Assist receives only exact stage telemetry references', () => {
  const rows = ENABLED_OFFROAD_CLASSES.map((race_class, index) => ({
    id: 'stage-' + index, race_class, setup_type: 'base', race_schedule_id: 'event-1', race_weekend_id: 'weekend-' + index,
  }));
  assert.deepEqual(buildRaceSetupChoices(rows).map(choice => choice.rows.length), [1, 1]);
  const telemetry = { elapsedMs: 300000, distanceMeters: 2400, maxSpeedMps: 22, averageSpeedMps: 8,
    maxLateralG: 0.7, maxAccelerationG: null, maxBrakingG: null, averageGpsAccuracyMeters: 4 };
  const refs = rows.map(row => ({ id: row.id + '-trace', setup_id: row.id, race_class: row.race_class,
    started_at: '2026-12-16T17:00:00Z', ended_at: '2026-12-16T17:05:00Z', telemetry }));
  const data = buildOffroadSetupAssistInput({
    raceClass: CLASS_10, stageName: 'Stage 1', setupId: 'stage-1', raceScheduleId: 'event-1', recordings: refs,
    state: {
      trackName: 'Desert shakedown', raceDate: '2026-12-16', offroad_event_section: 'Dry wash', notes: 'Setup notes',
      offroad_lr_cv_plunge_full_bump: '0', offroad_pinion_angle: '5', offroad_extra_gears: '[{"number":6,"value":""}]',
      [OFFROAD_FEEDBACK_KEY]: 'Driver report',
      [OFFROAD_TERRAIN_FEEDBACK_KEY]: writeOffroadTerrainFeedback({
        sand_whoops: { rating: 'poor', complaints: [{ symptom: 'Rear suspension packing', context: { area: 'Rear', condition: 'Acceleration', speed: 'High' } }], notes: 'Last set of whoops' },
        hardpack: { ...EMPTY_TERRAIN_ASSESSMENT, rating: 'good' },
        technical: { ...EMPTY_TERRAIN_ASSESSMENT, notes: 'No rating recorded' },
      }),
    },
  });
  assert.equal(data.offroadContext.template, 'class_10_v1');
  assert.equal(data.offroadContext.frontSuspension, 'Independent Double A-Arm');
  assert.equal(data.offroadContext.driverFeedback, 'Driver report');
  assert.equal(data.offroadContext.notes, 'Setup notes');
  assert.deepEqual(data.offroadContext.event, { raceScheduleId: 'event-1', name: 'Desert shakedown', date: '2026-12-16', raceSection: 'Dry wash' });
  assert.equal(data.currentSetup.offroad_lr_cv_plunge_full_bump, '0');
  assert.equal(data.currentSetup.offroad_pinion_angle, undefined);
  assert.equal(data.offroadContext.setupCompletion.filledFields, 2);
  assert.equal(data.offroadContext.terrainAssessments.length, 7);
  assert.deepEqual(data.offroadContext.terrainAssessments[0], {
    terrainId: 'sand_whoops', terrain: 'Sand Whoops', rating: 'poor', assessed: true,
    complaints: [{ symptom: 'Rear suspension packing', context: { area: 'Rear', condition: 'Acceleration', speed: 'High' } }], notes: 'Last set of whoops',
  });
  assert.equal(data.offroadContext.terrainAssessments[1].assessed, true);
  assert.equal(data.offroadContext.terrainAssessments[1].complaints.length, 0);
  assert.equal(data.offroadContext.terrainAssessments[6].assessed, false);
  assert.equal(data.offroadContext.terrainAssessments[6].notes, 'No rating recorded');
  assert.deepEqual(data.offroadContext.linkedTrackTrace.map(trace => trace.recordingId), ['stage-1-trace']);
  assert.deepEqual(data.offroadContext.linkedTrackTrace[0].telemetry, telemetry);
});

test('an open route ends anywhere, retains direction and omits missing measurements after a GPS interruption', () => {
  const points = [];
  const motion = emptyMotionTelemetry();
  const point = (seconds: number, lng: number, speed: number | null) => ({ lat: 34, lng, speed, accuracy: 4, heading: null, altitude: null, timestamp: new Date(seconds * 1000).toISOString() });
  points.push(captureStageSample(point(1, -116, 0), motion, points, false)!);
  points.push(captureStageSample(point(3, -115.999, 24), { ...motion, lateralG: -0.7, longitudinalG: -0.6 }, points, false)!);
  points.push(captureStageSample(point(18, -115.900, null), { ...motion, longitudinalG: 0.9 }, points, false)!);
  const result = summarizeStage(points, 19000);
  assert.equal(result.route.length, 2);
  assert.equal(result.route[0].length, 2, 'Review retains a short recorded route when smoothing keeps fewer than two points');
  assert.equal(points[2].lapNumber, null);
  assert.ok(points[2].interruptionBefore);
  assert.ok(result.distance! > 80 && result.distance! < 110, 'The unknown gap contributes no distance');
  assert.equal(result.maxSpeed, 24);
  assert.equal(result.avgSpeed, 12);
  assert.equal(result.maxLateral, 0.7);
  assert.equal(result.maxAcceleration, 0.6);
  assert.equal(result.maxBraking, 0.9);
  const noMotion = summarizeStage([points[0]], 5000);
  assert.equal(noMotion.maxBraking, null);
  assert.equal(noMotion.maxLateral, null);
  assert.equal(noMotion.distance, null);
  assert.equal(noMotion.maxSpeed, 0);
});
