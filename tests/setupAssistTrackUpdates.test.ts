import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as offroad from '../supabase/functions/_shared/offroad-setup-assist.ts';
import ts from 'typescript';
import * as response from '../supabase/functions/_shared/setup-assist-response.ts';
import { recommendationReferencesTelemetryEvidence } from '../supabase/functions/_shared/setup-assist-onlylaps-context.ts';
import * as road from '../src/lib/roadTrackFeedback.ts';
import { EXPANDED_CLASS_CONFIGS } from '../src/lib/setupLibrary.ts';
import { createNewRaceWeekendSessions, savedSessionLabel } from '../src/lib/raceWeekendSessions.ts';
import { buildLibraryCustomFields, libraryFieldsFromRow, SETUP_LIBRARY_KEY } from '../src/lib/setupLibraryStorage.ts';
import { componentFunction } from './setupLibraryHarness.ts';

const answer = {
  summary: 'Entry pushes; the rear steps out on exit.',
  recommended_changes: ['25 lb/in is an example value to verify.', '## Try one change at a time.'],
  why_reasoning: ['- Explain the mechanical balance.'],
  expected_effect: ['Less entry understeer.'],
  notes_cautions: ['Telemetry evidence: measured minimum speed is 31 mph.'],
};

test('response format fixes five headings, strips model markup and preserves values and telemetry evidence', () => {
  const formatted = response.formatSetupAssistResponse(JSON.stringify(answer))!;
  assert.deepEqual(formatted.match(/^## .+$/gm), ['## Summary', '## Recommended Changes', '## Why / Reasoning', '## Expected Effect', '## Notes / Cautions']);
  assert.match(formatted, /- 25 lb\/in/);
  assert.match(formatted, /- Try one change at a time\./);
  assert.ok(recommendationReferencesTelemetryEvidence(formatted));
  assert.equal(response.SETUP_ASSIST_RESPONSE_FORMAT.json_schema.strict, true);
  assert.equal(response.SETUP_ASSIST_RESPONSE_FORMAT.json_schema.schema.additionalProperties, false);
});

test('incomplete/refused/malformed answers cannot become successful suggestions', () => {
  for (const value of [null, '', 'plain markdown', '{}', JSON.stringify({ ...answer, summary: '' }), JSON.stringify({ ...answer, expected_effect: [1] })]) {
    assert.equal(response.formatSetupAssistResponse(value), null);
  }
  assert.match(response.formatSetupAssistResponse(JSON.stringify({ ...answer, notes_cautions: [] }))!, /## Notes \/ Cautions\n- None specified\./);
});

test('road controls have exactly six zones and separate corner and straightaway cycles', () => {
  assert.equal(road.ROAD_TRACK_ZONES.length, 6);
  assert.equal(road.ROAD_TRACK_ZONES.filter(zone => zone.section === 'High Speed S Turns').length, 1);
  for (const zone of road.ROAD_TRACK_ZONES) {
    const expected = zone.key === 'road_straightaway' ? ['over_geared', 'under_geared', 'perfect', ''] : ['understeer', 'oversteer', 'perfect', ''];
    let value = '';
    for (const next of expected) { value = road.cycleRoadHandling(zone.key, value); assert.equal(value, next); }
  }
  assert.equal(road.readRoadHandling('road_straightaway', 'understeer'), '');
  assert.equal(road.readRoadHandling('road_high_speed_s_turns', 'over_geared'), '');
});

test('all road/pavement classes use new defaults while dirt and saved labels stay intact', () => {
  for (const [car, config] of Object.entries(EXPANDED_CLASS_CONFIGS)) {
    if (config.category === 'road_course' || config.category === 'pavement_oval') {
      assert.deepEqual(createNewRaceWeekendSessions(car).map(s => [s.setupType, s.label]), [['base', 'Practice'], ['heat', 'Qualifying'], ['main', 'Race']]);
      assert.equal(savedSessionLabel({ race_class: car, setup_type: 'heat' }), 'Qualifying');
      assert.equal(savedSessionLabel({ race_class: car, setup_type: 'heat', session_label: 'Heat from an older weekend' }), 'Heat from an older weekend');
    }
  }
  assert.deepEqual(createNewRaceWeekendSessions('Dwarf Cars').map(s => s.label), ['Hot Laps', 'Heat', 'Main Event']);
});

test('actual dashboard save/load preserves six road values independently per session/class', () => {
  const save = componentFunction('SetupDashboard.tsx', 'buildPayload', { selectedCar: 'road_gt3', sessionLabels: {}, TAB_LABELS: { base: { short: 'Practice' }, heat: { short: 'Qualifying' } } });
  const load = componentFunction('SetupDashboard.tsx', 'loadSetupIntoState');
  const state = { raceClass: 'road_gt3', ...Object.fromEntries(road.ROAD_TRACK_KEYS.map(key => [key, key === 'road_straightaway' ? 'under_geared' : 'understeer'])) };
  const base = save(state, 'base', 'Road Weekend');
  const heat = save({ ...state, road_low_speed_entry: 'oversteer' }, 'heat', 'Road Weekend');
  assert.equal(base.session_label, 'Practice');
  assert.equal(heat.session_label, 'Qualifying');
  for (const key of road.ROAD_TRACK_KEYS) assert.equal(load(base)[key], state[key]);
  assert.equal(load(heat).road_low_speed_entry, 'oversteer');
  assert.equal(load(base).road_low_speed_entry, 'understeer');
  assert.deepEqual(libraryFieldsFromRow({ ...base, race_class: 'road_gt4' }), {});
  const restored = load(base);
  const cleared = buildLibraryCustomFields('road_gt3', { ...restored, ...road.emptyRoadTrackFeedback() });
  assert.equal((cleared[SETUP_LIBRARY_KEY] as { values: Record<string, string> }).values.road_low_speed_entry, '');
});

test('copying chassis and applying a template clears road feedback as it clears oval feedback', () => {
  for (const fn of ['handleCopyLastSetup', 'handleCopyFromPastSetup', 'handleApplyBaseTemplate']) {
    let next;
    const source = { raceClass: 'road_gt3', road_low_speed_entry: 'oversteer', entry_handling: 'tight' };
    const action = componentFunction('SetupDashboard.tsx', fn, { ...road, offroad: false, isOffroadClass: () => false, activeTab: 'heat', selectedCar: 'road_gt3', setups: { base: source, heat: { ...source }, main: {} }, setSetups: update => { next = update({ base: source, heat: source }); }, setShowCopyFromPast() {}, setBaseTemplateMessage() {}, setTimeout() {}, setActiveTab() {}, setActiveView() {}, loadSetupIntoState: () => source });
    action({ race_class: 'road_gt3', setup_name: 'Template' });
    const result = fn === 'handleApplyBaseTemplate' ? next.base : next.heat;
    assert.equal(result.entry_handling, '');
    road.ROAD_TRACK_KEYS.forEach(key => assert.equal(result[key], ''));
  }
});

// Run the actual edge-function handler with mocked infrastructure, inspecting
// the generated API request instead of spending credits or mutating live data.
function edgeHandler(testing = false, permission: 'allowed' | 'denied' | 'error' | 'throw' = 'allowed', fixture?: {
  stage: offroad.OffroadAssistStage | null;
  recordings?: Array<{ started_at: string; ended_at: string; samples: unknown }>;
  quota?: 'limit' | 'complete';
}) {
  let handler: (req: Request) => Promise<Response>;
  let requestBody: any;
  let content: unknown = JSON.stringify(answer);
  let telemetryEnabled: boolean | undefined;
  let reserved = 0, finalized = 0, providerCalls = 0;
  const file = readFileSync(new URL('../supabase/functions/get-suggestions/index.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(file, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } });
  const modules = {
    '../_shared/setup-assist-response.ts': response,
    '../_shared/offroad-setup-assist.ts': offroad,
    '../_shared/usage-authorization.ts': {
      resolveServerMembership: async () => 'team',
      reserveUsage: async () => {
        reserved++;
        return fixture?.quota ? { status: fixture.quota, response: { suggestion: 'Cached result' } } : { status: 'reserved', reservation: {} };
      },
      finishUsage: async () => { finalized++; }, releaseUsage: async () => {},
    },
    'https://esm.sh/@supabase/supabase-js@2': { createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'test', app_metadata: { has_admin_full_access: true } } } }) },
      rpc: async () => { if(permission==='throw')throw Error('Permission service unavailable');return {data:{feature:'track_trace',allowed:permission==='allowed'},error:permission==='error'?Error('offline'):null}; },
      from(table: string) {
        const filters = new Map<string, string>();
        const query = { select: () => query, eq: (key: string, value: string) => { filters.set(key, value); return query; }, order: () => query,
          maybeSingle: async () => ({ data: filters.get('user_id') === 'test' && filters.get('id') === fixture?.stage?.id ? fixture?.stage : null, error: null }),
          limit: async () => {
            assert.deepEqual(Object.fromEntries(filters), { user_id: 'test', setup_id: fixture?.stage?.id, race_class: fixture?.stage?.race_class });
            return { data: table === 'track_trace_stage_recordings' ? fixture?.recordings : [], error: null };
          },
        };
        return query;
      },
    }) },
    '../_shared/beta-features.ts': { hasBetaFeatureForUser: async () => false },
    '../_shared/onlylaps-setup-context-store.ts': { createOnlyLapsSetupContextStore: () => ({}) },
    '../_shared/setup-assist-onlylaps-context.ts': { loadSetupAssistOnlyLapsPromptContext: async (options: { betaEnabled: boolean }) => { telemetryEnabled=options.betaEnabled;return { promptContext: null, debug: {} }; }, appendOnlyLapsTelemetryToSetupAssistPrompt: (prompt: string) => prompt, toBetaSetupAssistTelemetryDebug: () => null },
  };
  new Function('require', 'exports', 'Deno', 'fetch', 'console', code.outputText)(name => modules[name], {}, { env: { get: (key: string) => testing && key==='SUPABASE_URL' ? 'https://mfzajhnfonrfuiwxgvhe.supabase.co' : 'test' }, serve: callback => { handler = callback; } }, async (_url, options) => { providerCalls++; requestBody = JSON.parse(options.body); return new Response(JSON.stringify({ choices: [{ message: { content } }] })); }, { log() {}, error() {} });
  return { call: (body: object, auth = true) => handler(new Request('http://test', { method: 'POST', headers: { ...(auth ? { Authorization: 'Bearer test' } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })), body: () => requestBody, telemetryEnabled: () => telemetryEnabled, setContent: (value: unknown) => { content = value; }, stats: () => ({ reserved, finalized, providerCalls }) };
}

test('2027 Setup Assist uses central telemetry permission and permission outages preserve normal suggestions',async()=>{
  for(const permission of ['allowed','denied','error','throw'] as const){
    const edge=edgeHandler(true,permission);
    const response=await edge.call({raceClass:'Dwarf Cars',onlyfast_session_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
    assert.equal(response.status,200);assert.equal(edge.telemetryEnabled(),permission==='allowed');
    assert.match((await response.json()).suggestion,/## Summary/);
  }
});

test('suggestions and What If use correct dirt meanings, strict formatting and unchanged model/auth scope', async () => {
  for (const whatIfQuestion of [undefined, 'What if I soften the front spring?']) {
    const edge = edgeHandler();
    const result = await edge.call({ raceClass: 'Dwarf Cars', entry_handling: 'tight', exit_handling: 'loose', whatIfQuestion, race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    assert.equal(result.status, 200);
    const body = edge.body();
    assert.equal(body.model, 'gpt-4o-mini');
    assert.deepEqual(body.response_format, response.SETUP_ASSIST_RESPONSE_FORMAT);
    assert.match(body.messages[0].content, /Tight means.*pushes, understeers, or resists rotation/);
    assert.match(body.messages[0].content, /Loose means the rear steps out.*oversteers/);
    assert.match(body.messages[1].content, /Corner Entry: tight/);
    assert.equal((await result.json()).suggestion, response.formatSetupAssistResponse(JSON.stringify(answer)));
    assert.equal((await edge.call({ race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }, false)).status, 401);
    assert.equal((await edge.call({})).status, 400);
    edge.setContent(null);
    assert.equal((await edge.call({ race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })).status, 502);
  }
});

test('road/pavement requests use their discipline and supplied fields instead of dirt-only adjustments', async () => {
  for (const discipline of ['road_course', 'pavement_oval']) {
    const edge = edgeHandler();
    const result = await edge.call({ discipline, raceClass: 'road_gt3', currentSetup: { road_low_speed_entry: 'understeer', road_straightaway: 'over_geared', rf_spring_rate: '140' }, race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    assert.equal(result.status, 200);
    const prompt = edge.body().messages[1].content;
    assert.match(prompt, discipline === 'road_course' ? /expert road course racing/ : /expert pavement oval racing/);
    assert.match(prompt, /"rf_spring_rate":"140"/);
    assert.doesNotMatch(prompt, /Stagger: N\/A/);
    if (discipline === 'road_course') { assert.match(prompt, /Low Speed Turn Entry: understeer/); assert.match(prompt, /Straightaway: over geared/); assert.equal((prompt.match(/High Speed S Turns \(whole section\)/g) || []).length, 1); }
  }
});

test('Setup Assist and What If keep speed and phase feedback separate and require zone-specific advice', async () => {
  const values = {
    road_low_speed_entry: 'understeer', road_low_speed_exit: 'oversteer',
    road_high_speed_entry: 'perfect', road_high_speed_exit: 'understeer',
    road_high_speed_s_turns: 'oversteer', road_straightaway: 'under_geared',
  };
  for (const whatIfQuestion of [undefined, 'What if I adjust the front sway bar?']) {
    const edge = edgeHandler();
    const result = await edge.call({ discipline: 'road_course', raceClass: 'road_gt3', currentSetup: values, whatIfQuestion, race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
    assert.equal(result.status, 200);
    const [system, user] = edge.body().messages;
    for (const line of [
      'Low Speed Turn Entry: understeer', 'Low Speed Turn Exit: oversteer',
      'High Speed Turn Entry: perfect', 'High Speed Turn Exit: understeer',
      'High Speed S Turns (whole section): oversteer', 'Straightaway: under geared',
    ]) assert.ok(user.content.includes(line), line);
    assert.ok(system.content.includes(response.ROAD_HANDLING_INSTRUCTIONS));
    assert.match(system.content, /exact affected zone label and its reported condition/);
    assert.match(system.content, /perfect as a zone to preserve/);
    assert.match(system.content, /not specified as unknown/);
  }
  const dirt = edgeHandler();
  await dirt.call({ discipline: 'dirt_oval', race_weekend_key: 'Weekend', onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  assert.ok(!dirt.body().messages[0].content.includes(response.ROAD_HANDLING_INSTRUCTIONS), 'road instructions do not change dirt assistance');
});

const syntheticStageId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const syntheticStage = (race_class: offroad.OffroadAssistStage['race_class']): offroad.OffroadAssistStage => ({
  id: syntheticStageId, race_class, session_label: 'Stage 2', setup_type: 'heat', race_schedule_id: null,
  race_weekend_id: 'synthetic-weekend', track_name: 'SYNTHETIC – desert shakedown', race_date: '2026-12-16',
  track_condition: null, temperature: null, humidity: null, wind_speed: null, wind_direction: null, notes: 'Synthetic notes',
  custom_fields: { 'Shock service notes': 'Synthetic service record', onlyfast_setup_library_v1: {
    version: 1, race_class, values: { offroad_lf_compression_1: '0', offroad_lr_bump_contact_gap: 'N/A' },
  } },
});

function offroadTestAnswer(telemetry_evidence: string[] = []) {
  return JSON.stringify({ primary_issue: 'Synthetic stage feedback identifies the first issue to investigate.',
    likely_causes: ['Compare possible causes using measured travel and the driver report.'],
    recommended_adjustment: ['Inspect the relevant corner before changing any setting.'],
    why_it_may_help: ['Checking clearance distinguishes contact from damping.'],
    potential_trade_offs: ['Preserve the current response on the terrain rated Good.'],
    test_procedure: ['Run a controlled comparison after a qualified inspection.'],
    additional_information: ['Confirm the component model and operating limits.'], telemetry_evidence });
}

test('Offroad demo cases reach the existing provider with correct class, symptoms, setup and missing-data distinctions', async () => {
  const cases = [
    ['Trophy Truck', 'sand_whoops', ['Rear bucking', 'Rear suspension packing'], 'graded_road'],
    ['Trophy Truck', 'g_outs', ['Rear bottoming', 'Harsh bump stop engagement'], 'hardpack'],
    ['Class 10', 'rock_wash', ['Front suspension deflection', 'Harshness', 'Loss of traction'], 'graded_road'],
    ['Class 10', 'technical', ['Poor low-speed traction', 'Excessive body movement'], 'hardpack'],
  ] as const;
  for (const [raceClass, terrain, complaints, preserve] of cases) {
    const edge = edgeHandler(true, 'allowed', { stage: syntheticStage(raceClass) });
    edge.setContent(offroadTestAnswer());
    const result = await edge.call({ discipline: 'offroad_rally', raceClass, onlyfast_session_id: syntheticStageId,
      offroadDraft: { offroad_lr_cv_plunge_full_droop: '0', offroad_terrain_feedback_v1: JSON.stringify({
        [terrain]: { rating: 'poor', complaints: complaints.map(symptom => ({ symptom, context: { speed: 'Low', ...(terrain === 'technical' && { area: 'Rear' }) } })), notes: 'Synthetic report' },
        [preserve]: { rating: 'good' },
      }) } });
    assert.equal(result.status, 200);
    assert.deepEqual(edge.body().response_format, offroad.OFFROAD_ASSIST_RESPONSE_FORMAT);
    const [system, user] = edge.body().messages;
    assert.ok(system.content.includes(offroad.OFFROAD_ASSIST_CLASS[raceClass]));
    assert.match(system.content, /Never infer damping direction or a safe increment from turns-out alone/);
    assert.doesNotMatch(system.content, /Tight means the car/);
    const data = JSON.parse(user.content);
    assert.equal(data.raceClass, raceClass);
    assert.equal(data.stageName, 'Stage 2');
    assert.equal(data.event.name, 'SYNTHETIC – desert shakedown');
    assert.deepEqual(data.terrainAssessments.find(t => t.terrainId === terrain).complaints.map(c => c.symptom), complaints);
    assert.equal(data.terrainAssessments.find(t => t.terrainId === preserve).rating, 'good');
    assert.equal(data.terrainAssessments.find(t => t.terrainId === 'silt').assessed, false);
    assert.equal(data.setupSheet.find(f => f.key === 'offroad_lf_compression_1').value, '0');
    assert.equal(data.setupSheet.find(f => f.key === 'offroad_lf_compression_1').unit, 'turns out from fully closed');
    assert.equal(data.setupSheet.find(f => f.key === 'offroad_lr_bump_contact_gap').status, 'not_applicable');
    assert.equal(data.setupSheet.find(f => f.key === 'offroad_fuel_load').status, 'missing');
    assert.equal(data.setupSheet.some(f => f.key === 'offroad_lr_cv_plunge_full_droop'), raceClass === 'Class 10');
    assert.equal(data.setupSheet.some(f => f.key === 'offroad_anti_squat'), raceClass === 'Trophy Truck');
    assert.deepEqual(data.customFields, [{ name: 'Shock service notes', value: 'Synthetic service record' }]);
    assert.equal(data.telemetry.status, 'none');
    assert.deepEqual((await result.json()).suggestion.match(/^## .*$/gm), [
      '## Primary Issue', '## Likely Causes', '## Recommended Adjustment', '## Why It May Help',
      '## Potential Trade-Offs', '## Test Procedure', '## Additional Information',
    ]);
  }
});

test('Offroad What If carries prior response and exact-stage measured evidence while usage is charged through the shared gate', async () => {
  const sample = (second: number, speed: number, longitudinalG: number | null) => ({
    timestamp: `2026-12-16T10:00:0${second}Z`, latitude: 34.1234 + second / 10000, longitude: -115.0123,
    gpsAccuracy: 4, speed, longitudinalG, lateralG: 0.3,
  });
  const edge = edgeHandler(true, 'allowed', { stage: syntheticStage('Class 10'), recordings: [{
    started_at: '2026-12-16T10:00:00Z', ended_at: '2026-12-16T10:00:09Z',
    samples: [sample(0, 0, null), sample(1, 22, -0.5), sample(2, 16, 0.6)],
  }] });
  edge.setContent(offroadTestAnswer(['maxSpeedMps', 'peakBrakingG', 'route']));
  const result = await edge.call({ discipline: 'offroad_rally', raceClass: 'Class 10', onlyfast_session_id: syntheticStageId,
    whatIfQuestion: 'What if we reduce rear droop?', previousSetupAssist: 'Previously suggested inspecting both CV joints.' });
  assert.equal(result.status, 200);
  const prompt = JSON.parse(edge.body().messages[1].content);
  assert.equal(prompt.intent, 'what_if');
  assert.equal(prompt.question, 'What if we reduce rear droop?');
  assert.match(prompt.previousResponse, /both CV joints/);
  const recording = prompt.telemetry.recordings[0];
  assert.equal(recording.maxSpeedMps, 22);
  assert.equal(recording.peakBrakingG, 0.6);
  assert.equal(recording.peakAccelerationG, 0.5);
  assert.equal(recording.route[0].northMeters, 0);
  assert.doesNotMatch(edge.body().messages[1].content, /34\.1234|-115\.0123/);
  assert.match((await result.json()).suggestion, /Telemetry evidence:.*22.*0\.6.*do not identify terrain/);
  assert.deepEqual(edge.stats(), { reserved: 1, finalized: 1, providerCalls: 1 });
});

test('Offroad denies non-beta, foreign, mismatched or exhausted requests before calling the provider', async () => {
  const input = { discipline: 'offroad_rally', raceClass: 'Class 10', onlyfast_session_id: syntheticStageId };
  for (const [edge, status] of [
    [edgeHandler(false, 'allowed', { stage: syntheticStage('Class 10') }), 403],
    [edgeHandler(true, 'allowed', { stage: null }), 403],
    [edgeHandler(true, 'allowed', { stage: syntheticStage('Trophy Truck') }), 400],
    [edgeHandler(true, 'allowed', { stage: syntheticStage('Class 10'), quota: 'limit' }), 429],
    [edgeHandler(true, 'allowed', { stage: syntheticStage('Class 10'), quota: 'complete' }), 200],
  ] as const) {
    assert.equal((await edge.call(input)).status, status);
    assert.equal(edge.stats().providerCalls, 0);
    assert.equal(edge.stats().finalized, 0);
  }
});
