import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import React from 'react';
import TestRenderer from 'react-test-renderer';
import ts from 'typescript';
import * as configs from '../src/lib/classConfigs.ts';
import * as access from '../src/lib/setupLibraryAccess.ts';
import * as pavement from '../src/lib/pavementSetupValues.ts';
import * as library from '../src/lib/setupLibrary.ts';
import * as storage from '../src/lib/setupLibraryStorage.ts';
import { REFINED_DIRT_CLASSES, DIRT_SCHEMA_IDS, isLegacyRefinedDirtClass } from '../src/lib/dirtOvalSetupSchemas.ts';
import { DIRT_OVAL_KEY, DIRT_ORIGINAL_CUSTOM_FIELDS, dirtColumnAlias } from '../src/lib/dirtOvalSetupStorage.ts';
import { areSetupSheetsCompatible } from '../src/lib/setupLibrary.ts';
import { libraryFieldsFromRow, SETUP_LIBRARY_KEY } from '../src/lib/setupLibraryStorage.ts';
import { CLOSED_BETA_ACCESS, clearCachedBetaAccess, buildBetaAccessSnapshot, setCachedBetaAccess } from '../src/lib/betaFeatures.ts';
import { componentFunction } from './setupLibraryHarness.ts';

interface Snapshot { version: number; race_class: string; values: Record<string, string> }
interface SavedRow { race_class: string; notes?: string; setup_name?: string; custom_fields: Record<string, unknown>; [key: string]: unknown }
interface Fixture { config: configs.ClassConfig; fieldKeys: string[]; base: SavedRow; race: SavedRow }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dirtOvalPreRefinement.json', import.meta.url), 'utf8')) as {
  sourceCommit: string; normalSelectable: string[]; experimentalSelectable: string[]; untouched: Record<string, string>; classes: Record<string, Fixture>;
};
const fields = (id: string) => { const config = configs.getClassConfig(id); return [...config.extraSections.flatMap(s => s.fields), ...(config.legacyFields || [])]; };
const saveBase = componentFunction('CreateBaseSetupView.tsx', 'buildPayload');
const loadBase = componentFunction('CreateBaseSetupView.tsx', 'loadTemplateIntoState');
const saveRace = componentFunction('SetupDashboard.tsx', 'buildPayload');
const loadRace = componentFunction('SetupDashboard.tsx', 'loadSetupIntoState');
const snapshotKey = (id: string) => isLegacyRefinedDirtClass(id) ? DIRT_OVAL_KEY : SETUP_LIBRARY_KEY;
const snapshot = (row: SavedRow) => row.custom_fields[snapshotKey(row.race_class)] as Snapshot;
const jsonCopy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

test('prompt-specific geometry, fuel, drivetrain and wing fields remain class-specific and flexible', () => {
  const required: Record<string, string[]> = {
    Modified: ['ambient_temperature', 'track_temperature', 'fuel', 'lf_spring_free_length', 'rf_steering_arm_hole', 'lr_slider_spring_rate', 'lr_slider_preload', 'lr_trailing_arm', 'rr_trailing_arm', 'rr_axle_lead_lag', 'pull_bar_rate', 'pull_bar_angle', 'pull_bar_preload', 'lift_arm_shock', 'panhard_chassis_height', 'panhard_pinion_height', 'panhard_bar', 'proportioning_valve'],
    'Sport Mod': ['minimum_class_weight', 'nose_height', 'spoiler_height', 'lf_tire_compound', 'rf_spindle_height', 'lr_trailing_arm_frame_hole', 'rr_trailing_arm_axle_hole', 'top_link_length', 'top_link_chassis_hole', 'top_link_axle_hole', 'third_link', 'panhard_frame_height', 'panhard_axle_height'],
    'Pure Stock': ['sc_track', 'sc_date', 'toe_out', 'front_bump_clearance', 'lf_shock_part_number', 'rr_upper_trailing_arm_bushing', 'lr_lower_trailing_arm_bushing', 'pinion_angle', 'differential_type', 'brake_bias_adjuster'],
    'Sport Compact': ['car_make', 'car_model', 'drive_type', 'strut_tower_distance', 'rear_toe', 'lr_camber', 'rr_camber', 'transmission_type', 'differential_type', 'brake_bias'],
    Midgets: ['engine_specification', 'front_axle_width', 'front_axle_offset', 'rear_axle_width', 'rear_axle_offset', 'lf_torsion_arm_length', 'rf_radius_rod_holes', 'lr_torsion_stop', 'rr_birdcage_lower_hole', 'jacobs_ladder_strap', 'jacobs_ladder_mount', 'rear_axle_alignment', 'gearbox_ratio', 'drop_gears'],
    'Non-Wing Sprint Cars': ['front_axle_offset', 'front_panhard_height', 'jacobs_ladder_paddle', 'jacobs_ladder_strap', 'steering_arm_hole', 'lf_compression', 'rf_rebound', 'lf_upper_radius_rod_angle', 'rf_lower_radius_rod_angle', 'lr_axle_spacer', 'rr_axle_spacer', 'injection_system', 'main_bypass_jet', 'high_speed_bypass_jet', 'gearbox_ratio', 'quick_change_gear_pair', 'brake_bias_valve'],
    'Winged Sprint Cars': ['top_wing_size', 'top_wing_position', 'top_wing_angle', 'top_wing_sideboard', 'nose_wing_size', 'nose_wing_mount_hole', 'nose_wing_angle', 'lf_radius_rod_angle', 'rf_radius_rod_chassis_hole', 'lr_radius_rod_hole', 'rr_birdcage_upper_hole', 'main_bypass_nozzle', 'high_speed_bypass_pressure', 'high_speed_bypass_nozzle', 'wing_slider_status', 'quick_change_gear_set', 'final_drive', 'rear_brake_master_bias'],
  };
  for (const [id, keys] of Object.entries(required)) {
    const primary = configs.getClassConfig(id).extraSections.flatMap(s => s.fields);
    for (const key of keys) assert.ok(primary.some(f => f.key === key), `${id} missing ${key}`);
    assert.equal(primary.find(f => f.key === 'session_name')?.label, 'Session');
    assert.equal(primary.some(f => f.key === 'event_name'), !['Pure Stock', 'Sport Compact'].includes(id), `${id} separate Event where requested`);
    for (const c of ['lf', 'rf', 'lr', 'rr']) {
      for (const suffix of ['hot_pressure', 'temperature_inner', 'temperature_middle', 'temperature_outer']) assert.ok(primary.some(f => f.key === `${c}_${suffix}`));
    }
    for (const f of primary.filter(f => /hole|nozzle|jet|gear_pair|gear_set|torsion_bar|axle_offset/.test(f.key))) assert.equal(f.type, 'text', `${id} flexible ${f.key}`);
  }
  for (const key of ['rr_compression', 'rr_rebound']) assert.equal(fields('Modified').find(f => f.key === key)?.type, 'text');
});

test('existing class identities, release/selection state and every unrelated schema are unchanged', () => {
  assert.equal(fixture.sourceCommit, '0568dadbe8c30457058eb7c7ef1984e2a08a9abe');
  assert.deepEqual(access.getSelectableSetupClasses(CLOSED_BETA_ACCESS), fixture.normalSelectable);
  const experimental = buildBetaAccessSnapshot({ user_id: 'fixture', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]);
  assert.deepEqual(access.getSelectableSetupClasses(experimental), fixture.experimentalSelectable);
  for (const [id, hash] of Object.entries(fixture.untouched)) assert.equal(createHash('sha256').update(JSON.stringify(configs.getClassConfig(id))).digest('hex'), hash, id);
  for (const id of REFINED_DIRT_CLASSES) {
    const config = configs.getClassConfig(id), old = fixture.classes[id].config;
    assert.equal(config.name, old.name);
    assert.equal(config.developmentOnly, old.developmentOnly);
    assert.equal(config.releaseStatus, old.releaseStatus);
    assert.equal(config.schemaId, DIRT_SCHEMA_IDS[id]);
    assert.equal(config.layout, 'sections');
    assert.equal(config.extraSections.filter(s => s.layout === 'four-corners').length, 1);
    assert.equal(new Set(fields(id).map(f => f.key)).size, fields(id).length, id);
    for (const f of fields(id)) {
      assert.ok(f.section && f.label && f.type, `${id} ${f.key}`);
      assert.equal(f.applicableClass, id);
      assert.equal(f.required, undefined);
    }
  }
  for (const id of ['Midgets', 'Non-Wing Sprint Cars']) assert.ok(!fields(id).some(f => /wing/i.test(f.key + f.label)), id);
  const compact = fields('Sport Compact');
  assert.deepEqual(compact.find(f => f.key === 'drive_type')!.options!.map(o => o.value), ['', 'fwd', 'rwd']);
  for (const c of ['lr', 'rr']) assert.ok(compact.some(f => f.key === `${c}_camber`));
});

for (const id of REFINED_DIRT_CLASSES) test(`${id}: frozen pre-change base/race rows survive refinement, edit, save, reopen, copy and rename`, () => {
  clearCachedBetaAccess();
  const old = fixture.classes[id];
  for (const [row, load, save] of [[old.base, loadBase, saveBase], [old.race, loadRace, (state: Record<string, string>) => saveRace(state, 'heat', old.race.setup_name)]] as const) {
    const untouched = JSON.stringify(row), loaded = load(jsonCopy(row));
    const oldValues = (row.custom_fields[SETUP_LIBRARY_KEY] as Snapshot | undefined)?.values || {};
    for (const key of old.fieldKeys) {
      const value = oldValues[key] ?? row[key];
      if (value !== undefined && value !== null) assert.equal(loaded[key], String(value), `${id} retained ${key}`);
    }
    for (const f of configs.getClassConfig(id).extraSections.flatMap(s => s.fields)) {
      const alias = dirtColumnAlias(id, f.key);
      if (!old.fieldKeys.includes(f.key) && row[f.key] == null && row[alias] == null) assert.ok(!loaded[f.key], `${id} new field ${f.key} blank`);
    }
    assert.equal(loaded.notes, row.notes);
    const saved = jsonCopy(save(loaded)) as SavedRow;
    assert.equal(saved.race_class, id);
    assert.deepEqual(saved.custom_fields.legacy_extra, row.custom_fields.legacy_extra);
    assert.equal(load(saved).notes, row.notes);
    const reopened = load(saved);
    for (const [key, value] of Object.entries(snapshot(saved).values)) {
      if (fields(id).some(f => f.key === key)) assert.equal(reopened[key], value, `${id} reopened ${key}`);
    }
    if (!isLegacyRefinedDirtClass(id)) assert.equal(snapshot(saved).values.future_adjuster, 'retain future wing value');
    const copied = jsonCopy(save({ ...reopened, setup_name: 'Renamed copy' })) as SavedRow;
    assert.deepEqual(copied.custom_fields, saved.custom_fields);
    assert.equal(JSON.stringify(row), untouched, 'original saved row never mutated');
    const edit = fields(id).find(f => f.type === 'text')!.key;
    assert.equal(load(save({ ...reopened, [edit]: 'manufacturer hole 4 / red-red\nsecond line' }))[edit], 'manufacturer hole 4 / red-red\nsecond line');
  }
});

for (const id of REFINED_DIRT_CLASSES) test(`${id}: every new field, legacy field, notes and unknown snapshot values persist through base-to-race copying`, () => {
  const state = { raceClass: id, setup_name: 'New base', notes: 'Preserve notes\n0', ...Object.fromEntries(fields(id).map(f => [f.key, f.options?.find(o => o.value)?.value || (f.type === 'number' ? '12.125' : 'code / position\nsecond line')])) };
  const base = jsonCopy(saveBase(state)) as SavedRow;
  assert.equal(base.custom_fields.onlyfast_setup_library_v1 !== undefined, !isLegacyRefinedDirtClass(id), 'production legacy classes never gain the gated library marker');
  snapshot(base).values.future_chassis_position = 'keep unknown';
  snapshot(base).values.user_id = 'must not become row owner';
  const loaded = loadBase(base);
  assert.equal(loaded.user_id, undefined);
  for (const f of fields(id)) assert.equal(loaded[f.key], state[f.key]);
  const race = jsonCopy(saveRace(loaded, 'base', 'Race from base')) as SavedRow;
  const reopened = loadRace(race);
  const heat = jsonCopy(saveRace(reopened, 'heat', 'Race from base')) as SavedRow;
  assert.deepEqual(heat.custom_fields, race.custom_fields);
  assert.equal(snapshot(heat).values.future_chassis_position, 'keep unknown');
  assert.equal(heat.notes, state.notes);
  for (const other of REFINED_DIRT_CLASSES.filter(c => c !== id)) {
    assert.equal(areSetupSheetsCompatible(id, other), false);
    assert.equal(areSetupSheetsCompatible(id.toLowerCase(), other.toLowerCase()), false);
    const foreign = libraryFieldsFromRow({ ...base, race_class: other });
    assert.deepEqual(Object.keys(foreign), [DIRT_ORIGINAL_CUSTOM_FIELDS], `${id} cannot hydrate ${other}`);
    assert.throws(() => saveBase({ ...foreign, raceClass: other }), /Unsupported dirt setup snapshot/, 'a class-mismatched snapshot cannot be overwritten');
  }
  assert.equal(areSetupSheetsCompatible(id, id), true);
  if (id === 'Sport Compact') {
    const rwd = saveBase({ ...loaded, drive_type: 'rwd' });
    assert.equal(loadBase(rwd).drive_type, 'rwd');
  }
});

test('unsupported or malformed dirt snapshots retain their raw data and cannot be overwritten through base/race saves', () => {
  setCachedBetaAccess(buildBetaAccessSnapshot({ user_id: 'fixture', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]));
  try {
    for (const id of REFINED_DIRT_CLASSES) {
      const invalid = [
        { version: 2, race_class: id, values: { future_adjuster: 'keep future version' } },
        { version: 1, race_class: id, values: { future_adjuster: { nested: ['keep', 0] } } },
        'unrecognized snapshot representation',
      ].map(raw => ({ key: snapshotKey(id), raw }));
      invalid.push({ key: isLegacyRefinedDirtClass(id) ? SETUP_LIBRARY_KEY : DIRT_OVAL_KEY, raw: { version: 1, race_class: id, values: { future_adjuster: 'retain wrong envelope' } } });
      for (const { key, raw } of invalid) {
        const row = { race_class: id, notes: 'Keep original', custom_fields: { [key]: raw, retained_custom: { nested: [0, 'keep'] } } };
        const before = JSON.stringify(row);
        const hydrated = libraryFieldsFromRow(row);
        assert.deepEqual(Object.keys(hydrated), [DIRT_ORIGINAL_CUSTOM_FIELDS]);
        assert.deepEqual(JSON.parse(hydrated[DIRT_ORIGINAL_CUSTOM_FIELDS]).custom_fields, row.custom_fields);
        assert.throws(() => saveBase(loadBase(row)), /Unsupported dirt setup snapshot/);
        assert.throws(() => saveRace(loadRace(row), 'base', 'Copy'), /Unsupported dirt setup snapshot/);
        if (key === snapshotKey(id)) assert.throws(() => saveBase({ raceClass: id, [key]: JSON.stringify(raw) }));
        assert.equal(JSON.stringify(row), before);
      }
    }
  } finally { clearCachedBetaAccess(); }
});

const require = createRequire(import.meta.url);
const pdfOutput = { exports: {} as { buildSetupPdfHtml: (row: SavedRow) => string } };
const pdfSource = readFileSync(new URL('../src/lib/setupPdf.ts', import.meta.url), 'utf8');
new Function('require', 'module', 'exports', ts.transpileModule(pdfSource, { compilerOptions: { target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.CommonJS } }).outputText)(
  (id: string) => ({ '@/lib/classConfigs': configs, '@/lib/setupLibrary': library, '@/lib/setupLibraryAccess': access, '@/lib/setupLibraryStorage': storage }[id] || require(id)), pdfOutput, pdfOutput.exports);
test('PDF export includes refined and retained fields without printing reserved snapshot metadata', () => {
  setCachedBetaAccess(buildBetaAccessSnapshot({ user_id: 'fixture', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]));
  try {
    for (const id of REFINED_DIRT_CLASSES) {
      const state = { raceClass: id, ...Object.fromEntries(fields(id).map(f => [f.key, f.options?.find(o => o.value)?.value || '12.125'])) };
      const row = saveBase(state) as SavedRow;
      const html = pdfOutput.exports.buildSetupPdfHtml(row);
      for (const section of configs.getClassConfig(id).extraSections) assert.ok(html.includes(section.title.replaceAll('&', '&amp;')), section.title);
      assert.doesNotMatch(html, /onlyfast_dirt_oval_v1|onlyfast_dirt_original_custom_fields|onlyfast_setup_library_v1/);
      if (configs.getClassConfig(id).legacyFields?.length) assert.match(html, /Previous sheet values/);
      assert.match(html, /12.125/);
    }
  } finally { clearCachedBetaAccess(); }
});
const source = readFileSync(new URL('../src/components/ChassisSetupForm.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2021, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
type Props = { raceClass: string; data: Record<string, string>; customFields: never[]; onChange: (field: string, value: string) => void; baseSetup?: Record<string, string> };
const output = { exports: {} as { default: React.ComponentType<Props> } };
new Function('require', 'module', 'exports', compiled)((id: string) => ({
  '@/lib/classConfigs': configs, '@/lib/setupLibraryAccess': access, '@/lib/pavementSetupValues': pavement,
  '@/hooks/useBetaFeatures': { useBetaFeatures: () => CLOSED_BETA_ACCESS },
}[id] || require(id)), output, output.exports);
const Chassis = output.exports.default;
const { create, act } = TestRenderer;
for (const id of REFINED_DIRT_CLASSES) test(`${id}: actual four-corner form, changed-value highlighting and explicit weight calculation`, async () => {
  let state: Record<string, string> = { ...loadBase(fixture.classes[id].base), total_weight: '999', cross_weight: '52.5', ...Object.fromEntries(['lf', 'rf', 'lr', 'rr'].map((c, i) => [`${c}_${id === 'Pure Stock' ? 'weight' : 'corner_weight'}`, String(100 + i * 10)])) };
  let view: TestRenderer.ReactTestRenderer;
  const onChange = (key: string, value: string) => { state = { ...state, [key]: value }; };
  await act(async () => { view = create(React.createElement(Chassis, { raceClass: id, data: state, customFields: [], onChange, baseSetup: { ...state, total_weight: '998' } })); });
  for (const f of configs.getClassConfig(id).extraSections.flatMap(s => s.fields)) assert.ok(view!.root.findAll(n => ['input', 'select'].includes(String(n.type)) && n.props.id?.endsWith(`-${f.key}`)).length, f.key);
  const total = view!.root.findAllByType('input').find(n => n.props.id.endsWith('-total_weight'))!;
  assert.equal(total.props.readOnly, false);
  assert.match(total.props.className, /amber/);
  assert.equal(loadBase(saveBase(state)).total_weight, '999', 'no automatic calculation on save');
  await act(async () => view!.root.findAllByType('button').find(b => b.children.includes('Calculate weights'))!.props.onClick());
  assert.equal(state.total_weight, '460');
  assert.equal(state.cross_weight, '50');
  assert.equal(state.left_weight, '220');
  assert.equal(state.rear_weight, '250');
  await act(async () => view!.unmount());
});
