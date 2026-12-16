import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBetaAccessSnapshot, CLOSED_BETA_ACCESS } from '../src/lib/betaFeatures.ts';
import { OFFROAD_CLASSES, OFFROAD_FEEDBACK_KEY, TROPHY_TRUCK } from '../src/lib/offroadRally.ts';
import { canAccessSetupClass, getDisciplineSetupClasses } from '../src/lib/setupLibraryAccess.ts';
import { buildLibraryCustomFields, libraryFieldsFromRow } from '../src/lib/setupLibraryStorage.ts';
import { createNewRaceWeekendSessions } from '../src/lib/raceWeekendSessions.ts';
import { captureStageSample, summarizeStage } from '../src/features/track-trace/stageRecording.ts';
import { emptyMotionTelemetry } from '../src/features/track-trace/circuit/telemetryMath.ts';

const account = { user_id: 'synthetic', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' } as const;
const fullAccess = { feature_key: 'test_account_full_access', enabled: true };
const beta = buildBetaAccessSnapshot(account, [fullAccess, { feature_key: 'offroad_rally_beta', enabled: true }]);

test('Offroad/Rally shows 28 classes and gates the only released setup sheet with a dedicated beta flag', () => {
  assert.equal(OFFROAD_CLASSES.length, 28);
  assert.equal(new Set(OFFROAD_CLASSES).size, 28);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', CLOSED_BETA_ACCESS), []);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', buildBetaAccessSnapshot(account, [fullAccess])), []);
  assert.deepEqual(getDisciplineSetupClasses('offroad_rally', beta), [TROPHY_TRUCK]);
  assert.equal(canAccessSetupClass(TROPHY_TRUCK, beta), true);
  for (const car of OFFROAD_CLASSES.slice(1)) assert.equal(canAccessSetupClass(car, beta), false);
});

test('each stage snapshot reopens its own feedback and other disciplines retain their defaults', () => {
  assert.deepEqual(createNewRaceWeekendSessions(TROPHY_TRUCK).map(stage => stage.label), ['Stage 1', 'Stage 2', 'Stage 3']);
  assert.deepEqual(createNewRaceWeekendSessions('Modified').map(stage => stage.label), ['Hot Laps', 'Heat', 'Main Event']);
  assert.deepEqual(createNewRaceWeekendSessions('road_gt3').map(stage => stage.label), ['Practice', 'Qualifying', 'Race']);
  const fields = ['Stage 1 feedback', 'Stage 2 feedback'].map(value => buildLibraryCustomFields(TROPHY_TRUCK, { [OFFROAD_FEEDBACK_KEY]: value }));
  assert.deepEqual(fields.map(custom_fields => libraryFieldsFromRow({ race_class: TROPHY_TRUCK, custom_fields })[OFFROAD_FEEDBACK_KEY]), ['Stage 1 feedback', 'Stage 2 feedback']);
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
