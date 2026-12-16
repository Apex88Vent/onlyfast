// Browser checks against the real app with a local-only, simulated backend and GPS.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { trophyTruckExample, class10Example, class10WhatIfExample } from './offroad-assist-demo.mjs';
import { formatOffroadAssistResponse, makeOffroadAssistPrompt, offroadRecordingEvidence } from '../../supabase/functions/_shared/offroad-setup-assist.ts';

const { chromium } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href : 'playwright');
let origin = process.env.ONLYFAST_LAYOUT_URL;
let server;
if (!origin) {
  const root = resolve(process.env.ONLYFAST_OFFROAD_BUILD || 'tmp/offroad-beta-public/dist');
  await readFile(resolve(root, 'index.html'));
  const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const file = resolve(root, `.${extname(pathname) ? pathname : '/index.html'}`);
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    try { response.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
    catch { response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}
assert.equal(new URL(origin).hostname, '127.0.0.1');
const output = resolve(process.env.ONLYFAST_OFFROAD_OUTPUT || 'tmp/offroad-beta-screenshots');
const [width, height] = (process.env.ONLYFAST_OFFROAD_VIEWPORT || '390x844').split('x').map(Number);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.ONLYFAST_CHROME_PATH, channel: process.env.ONLYFAST_CHROME_PATH ? undefined : 'chrome', args: ['--no-proxy-server'] });
const backend = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';

async function fixture({ beta, onboarding = false }) {
  const user = { id: randomUUID(), email: 'offroad-qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { onboarding_completed: true } };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const session = { access_token: `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, exp: expires })}.fixture`, refresh_token: 'simulated', expires_at: expires, user };
  const state = { active_class: onboarding ? null : 'Dwarf Cars', active_discipline: 'dirt_oval', onboarding_step: onboarding ? 'discipline' : 'complete', tier: 'factory', unlimited: true, can_change: true };
  const tables = { race_setups: [], race_schedule: [], track_trace_stage_recordings: [] };
  const weekends = new Map();
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 640, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(session => {
    localStorage.setItem('onlyfast_cookie_consent', 'declined');
    localStorage.setItem('onlyfast_analytics_consent_preview_v1', 'denied');
    localStorage.setItem('onlyfast-2027-mfzajhnfonrfuiwxgvhe-auth', JSON.stringify(session));
    let watch = null;
    let last = 0;
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(callback) { callback({ coords: { latitude: 34, longitude: -115.998 } }); },
      watchPosition(callback) { watch = callback; return 1; }, clearWatch() { watch = null; },
    } });
    window.feedSimulatedFix = (longitude, speed, latitude = 34) => {
      last = Math.max(Date.now(), last + 1);
      watch?.({ timestamp: last, coords: { latitude, longitude, accuracy: 4, heading: 90, speed, altitude: null } });
    };
  }, session);
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (url.hostname === 'nominatim.openstreetmap.org') return route.fulfill({ json: { display_name: 'Test course, Nevada' } });
    if (url.hostname === 'api.open-meteo.com') return route.fulfill({ json: { current: {
      temperature_2m: 74, relative_humidity_2m: 30, wind_speed_10m: 8, wind_direction_10m: 315,
    } } });
    if (url.origin !== backend) return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PATCH, DELETE', 'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*' } });
    const method = request.method();
    const object = request.headers().accept?.includes('vnd.pgrst.object');
    const name = url.pathname.split('/').at(-1);
    const args = request.postDataJSON() || {};
    let data = object ? null : [];
    if (url.pathname.startsWith('/auth/')) data = name === 'user' ? user : session;
    else if (name === 'get-suggestions') {
      const stage = tables.race_setups.find(row => row.id === args.onlyfast_session_id && row.race_class === args.raceClass && row.user_id === user.id);
      assert.ok(stage, 'Setup Assist must send the exact saved stage and vehicle');
      assert.equal(args.discipline, 'offroad_rally');
      assert.match(args.request_id, /^[\da-f-]{36}$/);
      const evidence = tables.track_trace_stage_recordings.filter(row => row.setup_id === stage.id && row.race_class === stage.race_class)
        .map(offroadRecordingEvidence).filter(Boolean);
      const { prompt } = makeOffroadAssistPrompt(stage, args, evidence);
      const analysis = JSON.parse(prompt);
      assert.equal(analysis.terrainAssessments.length, 7);
      const buggy = args.raceClass === 'Class 10';
      const prefix = buggy ? 'class-10' : 'trophy-truck';
      if (args.whatIfQuestion === 'Synthetic quota check') {
        return route.fulfill({ status: 429, json: { error: 'Rookie accounts include 1 Setup Assist per race weekend. Upgrade to Pro for unlimited Setup Assist.' },
          headers: { 'access-control-allow-origin': origin } });
      }
      if (stage.session_label === 'Stage 1') {
        assert.equal(analysis.terrainAssessments[0].rating, 'poor');
        assert.equal(analysis.setupSheet.find(field => field.key === 'offroad_lf_compression_1').value, '2.5');
      }
      if (args.whatIfQuestion) {
        assert.equal(analysis.intent, 'what_if');
        assert.ok(analysis.previousResponse?.includes('## Primary Issue'));
      }
      const example = args.whatIfQuestion ? class10WhatIfExample : buggy ? class10Example : trophyTruckExample;
      const suggestion = formatOffroadAssistResponse(JSON.stringify({ ...example,
        telemetry_evidence: evidence.length ? ['maxSpeedMps', 'route', 'averageGpsAccuracyMeters'] : [],
      }), evidence);
      assert.ok(suggestion);
      if (stage.session_label === 'Stage 1') await writeFile(resolve(output, `${prefix}-${args.whatIfQuestion ? 'what-if' : 'recommendation'}.md`), suggestion + '\n');
      data = { suggestion };
    }
    else if (name === 'scan-timing-screen') {
      assert.ok(tables.race_setups.some(row => row.id === args.sessionId && row.setup_type === 'main'));
      data = { success: true, parsed_data: { best_lap_time: '54.321', finishing_position: 2 } };
    }
    else if (url.pathname.includes('/rpc/')) {
      if (name === 'get_onlyfast_2027_environment') data = { project_ref: 'mfzajhnfonrfuiwxgvhe', schema_version: 'phase1b-v1' };
      if (name === 'get_active_race_class_state') data = state;
      if (name === 'save_racing_onboarding_progress') data = Object.assign(state, { onboarding_step: args.p_step, onboarding_discipline: args.p_discipline, onboarding_race_class: args.p_class });
      if (name === 'complete_racing_onboarding') data = Object.assign(state, { onboarding_step: 'complete', active_class: state.onboarding_race_class, active_discipline: state.onboarding_discipline });
      if (name === 'change_active_race_class') data = Object.assign(state, { active_class: args.p_new_class, active_discipline: 'offroad_rally' });
      if (name === 'get_onlyfast_2027_account_access') data = { active_class: state.active_class, selection_required: false, tier: 'factory', counts: { base: 0, regular: 0 } };
      if (name === 'get_onlyfast_2027_billing_status') data = { version: 1, user_id: user.id, server_now: new Date().toISOString(), tier: 'factory', valid_until: null, provider: null, store: null, interval: null, status: 'active', expires_at: null, trial_ends_at: null, will_renew: null, promo_claimed_at: null, promo_expires_at: null, claim_window_start: '2027-01-01T00:00:00Z', claim_window_end: '2027-02-01T00:00:00Z', claim_eligible: false, grandfathered: false, protection_status: null, protection_ends_at: null };
      if (name === 'get_onlyfast_test_tier') data = 'factory';
      if (name === 'get_onlyfast_membership') data = { tier: 'factory' };
      if (name === 'get_track_trace_permission') data = { allowed: true, can_record: true, feature: 'track_trace', tier: 'factory' };
      if (name === 'get_onlyfast_2027_setup_edit_state') data = { readable: true, editable: true, created_at: new Date().toISOString() };
      if (name === 'list_user_setup_summaries') data = tables.race_setups;
    } else if (name === 'beta_tester_accounts') data = beta ? { user_id: user.id, is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' } : null;
    else if (name === 'user_feature_flags') data = beta ? ['test_account_full_access', 'offroad_rally_beta'].map(feature_key => ({ feature_key, enabled: true })) : [];
    else if (name === 'user_subscriptions') data = object ? { plan: 'factory', status: 'active', active_race_class: state.active_class } : [];
    else if (name in tables) {
      const rows = tables[name];
      const filtered = rows.filter(row => [...url.searchParams].every(([key, value]) => !value.startsWith('eq.') || String(row[key]) === value.slice(3)));
      if (method === 'POST') {
        const row = { id: randomUUID(), created_at: new Date().toISOString(), ...args };
        if (name === 'race_setups' && row.setup_type !== 'base_template' && !row.race_weekend_id) {
          const key = row.race_class + ':' + (row.race_schedule_id || row.race_date + ':' + row.track_name);
          if (!weekends.has(key)) weekends.set(key, randomUUID());
          row.race_weekend_id = weekends.get(key);
        }
        rows.push(row); data = object ? row : [row];
      } else if (method === 'PATCH') {
        filtered.forEach(row => Object.assign(row, args)); data = object ? filtered[0] ?? null : filtered;
      } else if (method === 'DELETE') {
        tables[name] = rows.filter(row => !filtered.includes(row)); data = [];
      } else data = object ? filtered[0] ?? null : filtered;
    }
    await route.fulfill({ status: 200, json: data, headers: { 'access-control-allow-origin': origin } });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}/app`, { waitUntil: 'domcontentloaded' });
  return { context, page, state, tables, errors };
}

const capture = async (page, name, fullPage = false) => {
  await assertViewport(page, name);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage, timeout: 30000, animations: 'disabled',
    style: fullPage ? notebookCaptureStyle : undefined });
};
const notebookCaptureStyle = `
  header.sticky, nav[aria-label="Dashboard navigation"], div.sticky:has(> button), [aria-label="Save setup"] {
    position: static !important;
  }
`;
async function assertViewport(page, name) {
  assert.ok(await page.evaluate(expected => document.documentElement.scrollWidth <= expected + 1, width), `${name} must fit the ${width}px viewport`);
}
async function captureSection(section, name) {
  await assertViewport(section.page(), name);
  await section.page().evaluate(() => document.activeElement?.blur());
  await section.screenshot({ path: resolve(output, name + '.png'), style: notebookCaptureStyle, animations: 'disabled' });
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const stage = (page, name) => page.getByRole('tab', { name, exact: true });
const menu = (page, name) => page.getByRole('navigation', { name: 'App sections' }).getByRole('button', { name });
const jumpNav = page => page.getByRole('navigation', { name: 'Jump to setup section' });
const card = (page, name) => page.getByRole('region', { name, exact: true });
const cornerBlock = (page, name) => card(page, 'Four Corners').getByRole('group', { name, exact: true });
const terrainCard = page => card(page, 'Terrain Handling Diagram');
const terrainCourse = page => terrainCard(page).getByRole('region', { name: 'Scrollable terrain course' });
const terrainButton = (page, terrain, rating) => button(terrainCourse(page), `${terrain}: ${rating}`);
const setupValues = row => row.custom_fields.onlyfast_setup_library_v1.values;
const savedTerrain = row => JSON.parse(setupValues(row).offroad_terrain_feedback_v1 || '{}');
const lfRideTube = page => cornerBlock(page, 'Left Front (LF)')
  .getByRole('group', { name: /^Bypass Compression/ }).getByLabel(/^Tube 1 — Ride Zone/);

async function switchVehicle(page, previous, next) {
  await button(page, 'Open menu').click();
  await menu(page, /^Home/).click();
  await button(page, 'Change current class from ' + previous).click();
  await page.locator('#active-class-select').selectOption(next);
  await button(page, 'Change Class').click();
  await button(page, 'Change current class from ' + next).waitFor();
}

async function createScheduleEvent(page) {
  await button(page, 'Open menu').click();
  await menu(page, /^Schedule/).click();
  await button(page, 'Add Race').click();
  await page.getByLabel('Start Date').fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel('Track', { exact: false }).last().fill('Simulated Desert Test');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Simulated Desert Test', { exact: true }).first().waitFor();
}

async function fillVehicleNotebook(page, raceClass) {
  const buggy = raceClass === 'Class 10';
  await card(page, 'General Chassis').waitFor();
  assert.equal(await card(page, 'Four Corners').locator('details, summary').count(), 0);
  for (const name of ['Left Front (LF)', 'Right Front (RF)', 'Left Rear (LR)', 'Right Rear (RR)']) {
    await cornerBlock(page, name).getByRole('group', { name: 'Coil-Over Shock', exact: true }).waitFor();
  }
  for (const [label, value] of [['Left Front', '500.5'], ['Right Front', '600'], ['Left Rear', '700'], ['Right Rear', '800']]) {
    await page.getByLabel(label + ' Weight (lb)', { exact: true }).fill(value);
  }
  await page.getByLabel('Measured Total Weight with Driver and Co-Driver (lb)', { exact: true }).fill('2700');
  await page.getByText('Calculated 2600.5 lb', { exact: true }).waitFor();
  const conditions = card(page, 'Track & Conditions');
  await conditions.getByLabel('Event / Race Section', { exact: true }).fill('Rocky ridge to dry wash');
  await conditions.getByLabel('Deep Sand', { exact: true }).check();
  await conditions.getByLabel('Rocky Wash', { exact: true }).check();
  await conditions.getByLabel('Custom Terrain Description').fill('Synthetic course notes');
  await conditions.getByLabel('Ambient Temperature (°F)', { exact: true }).fill('76');
  await conditions.getByLabel('Track / Surface Temperature (°F)', { exact: true }).fill('84');
  const corner = cornerBlock(page, 'Left Front (LF)');
  assert.equal(await corner.getByLabel('Static Camber (degrees)', { exact: true }).isEditable(), true);
  await corner.getByLabel('Static Camber (degrees)', { exact: true }).fill('-1.25');
  await lfRideTube(page).fill('1/4');
  await button(corner, 'Add Compression Tube').click();
  await corner.getByLabel('Compression Tube 4', { exact: true }).fill('0.75');
  await corner.getByLabel('Coil-Over Nitrogen Pressure (PSI)', { exact: true }).fill('0');
  await button(corner, 'Copy LF to RF').click();
  assert.equal(await cornerBlock(page, 'Right Front (RF)').getByLabel('Static Camber (degrees)', { exact: true }).inputValue(), '-1.25');
  if (buggy) {
    const geometry = cornerBlock(page, 'Left Rear (LR)').getByRole('group', { name: 'Independent Rear Suspension — Boxed Trailing Arm' });
    await geometry.getByLabel('CV Plunge Clearance at Full Droop (mm)').fill('0');
    await geometry.getByLabel('CV Operating Angle at Full Bump (optional) (degrees)').fill('N/A');
    assert.equal(await card(page, 'Rear End & 4-Link Geometry').count(), 0);
  } else {
    assert.equal(await page.getByLabel('CV Plunge Clearance at Full Droop (mm)').count(), 0);
  }
  if (!buggy) {
    await page.getByLabel('Lower Trailing Arm Length, Eye-to-Eye (in)').fill('32 1/4');
  }
  if (buggy) {
    await page.getByRole('group', { name: 'Front Sway Bar' }).getByLabel('Bar Diameter (in)').fill('1 1/4');
  } else {
    await page.getByLabel('Engine Coolant Fan On Temperature (°F)', { exact: true }).fill('190');
  }
  if (buggy) {
    await page.getByLabel('First Gear Ratio', { exact: true }).fill('2.5');
    await page.getByLabel('Fifth Gear Ratio', { exact: true }).fill('0.75');
    await button(page, 'Add Gear Ratio').click();
    await page.getByLabel('Gear Ratio 6', { exact: true }).fill('N/A');
    assert.equal(await page.getByLabel('Transmission Model', { exact: true }).count(), 0);
  } else {
    await page.getByLabel('Transmission Model', { exact: true }).fill('Synthetic transmission');
    assert.equal(await page.getByLabel('Transaxle Manufacturer / Model', { exact: true }).count(), 0);
  }
  assert.equal(await lfRideTube(page).inputValue(), '1/4');
  await page.getByLabel('Setup notes', { exact: true }).fill('Synthetic baseline notes');
}

async function captureStageNotebook(page, prefix, buggy) {
  const sections = [
    ['offroad-conditions', 'conditions'], ['offroad-terrain-handling', 'terrain'], ['offroad-general', 'general'], ['offroad-four-corners', 'four-corners'],
    ...(buggy ? [['offroad-sway-steering', 'sway-steering'], ['offroad-buggy-drivetrain', 'drivetrain']]
      : [['offroad-four-link', 'four-link'], ['offroad-truck-drivetrain', 'drivetrain'], ['offroad-thermal', 'thermal']]),
    ['offroad-notes', 'notes'], ['custom-fields-heading', 'custom-fields'],
    ['offroad-scan-timing', 'scan-timing'], ['offroad-setup-assist', 'setup-assist'],
  ];
  const selectors = ['[aria-label="OnlyFast Track Trace"]', 'h3:has-text("Use Base Setup")', 'nav[aria-label="Jump to setup section"]',
    ...sections.slice(0, -1).map(([id]) => `#${id}`), 'h3:text-is("Timing Data")', '#offroad-setup-assist'];
  let lastTop = -Infinity;
  for (const selector of selectors) {
    const item = page.locator(selector);
    await item.waitFor();
    const { y } = await item.boundingBox();
    assert.ok(y > lastTop, selector + ' must follow the preceding notebook card');
    lastTop = y;
  }
  await capture(page, prefix + '-stage-notebook', true);
  for (const [id, name] of sections) {
    const section = page.locator(id === 'custom-fields-heading' ? 'section[aria-labelledby="custom-fields-heading"]' : `#${id}`);
    await captureSection(section, prefix + '-' + name);
  }
  await captureSection(page.getByRole('heading', { name: 'Timing Data', exact: true }).locator('../..'), prefix + '-timing-data');
  const fourCornersJump = jumpNav(page).getByRole('link', { name: 'Four Corners', exact: true });
  await fourCornersJump.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'offroad-four-corners');
  const target = await page.locator('#offroad-four-corners').boundingBox();
  assert.ok(target.y >= 64 && target.y < height, 'section jump must land below the app header');
  await jumpNav(page).getByRole('link', { name: 'Terrain Handling', exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'offroad-terrain-handling');
}

async function assessTerrains(page, prefix, buggy) {
  const course = terrainCourse(page);
  const labels = ['Sand Whoops', 'Hardpack', 'G-Outs', 'Graded Road', 'Silt', 'Rock Wash', 'Technical'];
  assert.deepEqual(await course.getByRole('button').evaluateAll(buttons => buttons.map(element => element.getAttribute('aria-label'))),
    labels.map(label => `${label}: Not Set`));
  assert.equal(await course.locator('[data-terrain-outline]').count(), 7);
  const surfaces = () => course.locator('[data-terrain]').evaluateAll(groups => groups.map(group => [
    group.querySelector('[data-terrain-outline]').getAttribute('stroke'), group.querySelector('[data-terrain-ground]').getAttribute('fill'),
  ]));
  const blankColors = await surfaces();
  for (const [index, label] of labels.entries()) {
    const ratings = ['Not Set', 'Good', 'Needs Improvement', 'Poor'];
    const colors = new Set();
    for (const [step, rating] of ratings.entries()) {
      const terrain = terrainButton(page, label, rating);
      if (step === 0) {
        await terrain.focus();
        await terrain.press('Space');
      } else {
        await terrain.click();
      }
      const next = ratings[(step + 1) % ratings.length];
      await terrainButton(page, label, next).waitFor();
      const updated = await surfaces();
      assert.deepEqual(updated.filter((_, terrainIndex) => terrainIndex !== index), blankColors.filter((_, terrainIndex) => terrainIndex !== index));
      colors.add(JSON.stringify(updated[index]));
    }
    assert.equal(colors.size, 4);
  }
  for (const [label, count] of [['Sand Whoops', 3], ['Hardpack', 1], ['G-Outs', 2], ['Graded Road', 1], ['Rock Wash', 3]]) {
    for (const rating of ['Not Set', 'Good', 'Needs Improvement'].slice(0, count)) await terrainButton(page, label, rating).click();
  }
  const feedback = terrainCard(page);
  await feedback.getByLabel('Feedback for', { exact: true }).selectOption('sand_whoops');
  for (const symptom of ['Rear suspension packing', 'Rear bucking', 'Loss of whoop rhythm']) await button(feedback, symptom).click();
  await feedback.getByLabel('Complaint', { exact: true }).selectOption('Rear suspension packing');
  await feedback.getByLabel('Vehicle area', { exact: true }).selectOption('Rear');
  await feedback.getByLabel('Driving condition', { exact: true }).selectOption('Acceleration');
  await feedback.getByLabel('Vehicle speed', { exact: true }).selectOption('High');
  await feedback.getByLabel(/^Sand Whoops notes/).fill('Rear kicks after the third row of whoops.');
  await feedback.getByLabel('Feedback for', { exact: true }).selectOption('g_outs');
  await button(feedback, 'Rear bottoming').click();
  if (width < 640) {
    await course.evaluate(element => { element.scrollLeft = element.scrollWidth / 3.5; });
    await captureSection(feedback, prefix + '-terrain-g-outs');
  }
  await feedback.getByLabel('Feedback for', { exact: true }).selectOption('rock_wash');
  await button(feedback, buggy ? 'Poor suspension compliance' : 'Harshness').click();
  await button(feedback, 'Other').click();
  await feedback.getByLabel(/^Rock Wash notes/).fill('Sharp deflection crossing the loose rocks.');
  const scrollWidth = await course.evaluate(element => {
    element.scrollLeft = element.scrollWidth;
    return element.scrollLeft;
  });
  if (width < 640) assert.ok(scrollWidth > 0, 'mobile course must scroll independently');
  await captureSection(feedback, prefix + '-terrain-rock-wash');
  await feedback.getByLabel('Feedback for', { exact: true }).selectOption('sand_whoops');
  await feedback.getByLabel('Complaint', { exact: true }).selectOption('Rear suspension packing');
  await course.evaluate(element => { element.scrollLeft = 0; });
  const assist = page.locator('#offroad-setup-assist');
  await assist.getByText('5 of 7 terrain types assessed', { exact: true }).waitFor();
  await assist.getByText('6 handling complaints reported', { exact: true }).waitFor();
  assert.equal(await assist.getByText('Technical', { exact: true }).locator('..').getByText('Not Set', { exact: true }).count(), 1);
  assert.equal(await assist.getByText('Entry', { exact: true }).count(), 0);
}

try {
  const normal = await fixture({ beta: false, onboarding: true });
  await normal.page.getByRole('heading', { name: 'Select Your Discipline' }).waitFor();
  for (const name of ['Offroad/Rally', 'Motorcycle Racing', 'RC Racing']) {
    assert.equal(await normal.page.locator(`[aria-label="${name} - Coming Soon"]`).getAttribute('aria-disabled'), 'true');
  }
  await capture(normal.page, '01-discipline-coming-soon', true);
  await normal.page.goto(`${origin}/track-trace?mode=stage`);
  await normal.page.getByText('Stage Recording requires an authorized Offroad/Rally vehicle.').waitFor();
  await normal.context.close();

  const dirt = await fixture({ beta: false });
  await createScheduleEvent(dirt.page);
  await button(dirt.page, 'Open menu').click();
  await menu(dirt.page, /^Home/).click();
  await button(dirt.page, 'View Data').click();
  await dirt.page.getByRole('heading', { name: 'General Chassis', exact: true }).waitFor();
  await dirt.page.getByRole('heading', { name: 'OnlyFast Setup Assist', exact: true }).waitFor();
  await dirt.page.getByRole('heading', { name: 'Corner Handling Diagram', exact: true }).waitFor();
  assert.equal(await terrainCard(dirt.page).count(), 0);
  await capture(dirt.page, 'dirt-oval-comparison', true);
  await dirt.context.close();

  const owner = await fixture({ beta: true, onboarding: true });
  const { page, state, tables } = owner;
  const discipline = page.getByRole('button', { name: /^Offroad\/Rally -/ });
  await discipline.waitFor();
  await capture(page, '02-discipline-beta', true);
  await discipline.click();
  await page.getByRole('heading', { name: 'Select Your Car' }).waitFor();
  assert.equal(await page.locator('[aria-label$=" - Coming Soon"][aria-disabled=true]').count(), 26);
  await page.getByRole('button', { name: /^Class 10 -/ }).waitFor();
  await capture(page, '03-offroad-class-selection');
  await page.getByRole('button', { name: /^Trophy Truck -/ }).click();
  await button(page, 'Continue with current access').click();
  await button(page, 'Continue Saved Setup').waitFor();
  assert.equal(state.active_class, 'Trophy Truck');
  for (const raceClass of ['Trophy Truck', 'Class 10']) {
    const buggy = raceClass === 'Class 10';
    const prefix = buggy ? 'class-10' : 'trophy-truck';
    if (buggy) {
      await page.goto(origin + '/app');
      await switchVehicle(page, 'Trophy Truck', 'Class 10');
    }
    await button(page, 'Open menu').click();
    await menu(page, /^Base Setups/).click();
    const baseName = raceClass + ' simulated baseline';
    await page.getByLabel('Template Name').fill(baseName);
    await fillVehicleNotebook(page, raceClass);
    await page.getByRole('button', { name: /^Custom Fields/ }).click();
    await page.getByLabel('New field name').fill('QA reference');
    await button(page, 'Add').click();
    await page.getByLabel('QA reference', { exact: true }).fill('Simulated baseline value');
    await button(page, 'Save Template').click();
    await button(page, 'Update Template').waitFor();
    await page.getByLabel('QA reference', { exact: true }).fill('Simulated edited baseline value');
    await button(page, 'Update Template').click();
    await page.getByText('Updated "' + baseName + '"', { exact: true }).waitFor();
    const savedBase = tables.race_setups.find(row => row.setup_type === 'base_template' && row.race_class === raceClass);
    assert.equal(savedBase.custom_fields['QA reference'], 'Simulated edited baseline value');
    assert.equal(setupValues(savedBase).offroad_lf_compression_1, '1/4');
    assert.equal(setupValues(savedBase).offroad_lf_coil_nitrogen, '0');
    assert.equal(setupValues(savedBase).offroad_lf_static_camber, '-1.25');
    assert.equal(setupValues(savedBase).offroad_rf_static_camber, '-1.25');
    assert.equal(setupValues(savedBase).offroad_event_section, 'Rocky ridge to dry wash');
    assert.equal(setupValues(savedBase).offroad_ambient_temp, '76');
    if (buggy) {
      assert.equal(setupValues(savedBase).offroad_front_bar_diameter, '1 1/4');
      assert.equal(setupValues(savedBase).offroad_gear_1, '2.5');
    } else {
      assert.equal(setupValues(savedBase).offroad_coolant_fan_on, '190');
      assert.equal(setupValues(savedBase).offroad_transmission_model, 'Synthetic transmission');
    }
    if (!buggy) await createScheduleEvent(page);
    assert.equal(tables.race_schedule.length, 1);
    await button(page, 'Open menu').click();
    await menu(page, /^Home/).click();
    await button(page, 'View Data').click();
    await page.getByText('Stage 1', { exact: true }).first().waitFor();
    for (const label of ['Stage 1', 'Stage 2', 'Stage 3']) await stage(page, label).waitFor();
    await button(page, 'Choose Template').click();
    await page.getByRole('button', { name: new RegExp(baseName) }).click();
    await page.getByText('Applied base template: ' + baseName).waitFor();
    assert.equal(await lfRideTube(page).inputValue(), '1/4');
    await lfRideTube(page).fill('2.5');
    const conditions = card(page, 'Track & Conditions');
    await button(conditions, 'GPS Autofill').click();
    await conditions.getByText('Location and weather filled in!').waitFor();
    assert.equal(await conditions.getByLabel('Temp (°F)', { exact: true }).inputValue(), '74');
    assert.equal(await conditions.getByLabel('Ambient Temperature (°F)', { exact: true }).inputValue(), '76');
    await page.getByLabel('Event or route name').fill('Simulated Desert Test');
    await page.getByLabel('Setup notes', { exact: true }).fill('Check the rocky ridge and recheck pressures before the dry wash.');
    await page.getByLabel('Driver feedback for Stage 1').fill('Simulated Stage 1 driver note');
    await assessTerrains(page, prefix, buggy);
    await captureStageNotebook(page, prefix, buggy);
    await button(page.locator('#offroad-setup-assist'), 'Get Setup Suggestions').click();
    await page.getByText('Save this stage first to use Setup Assist.', { exact: true }).waitFor();
    await stage(page, 'Stage 2').click();
    assert.equal(await lfRideTube(page).inputValue(), '');
    await terrainButton(page, 'Sand Whoops', 'Not Set').click();
    await terrainCard(page).getByLabel(/^Sand Whoops notes/).fill('Stage 2 was smoother.');
    await button(page, 'Copy Stage 1').click();
    await terrainButton(page, 'Sand Whoops', 'Good').waitFor();
    await button(page, 'Choose Template').click();
    await page.getByRole('button', { name: new RegExp(baseName) }).click();
    await page.getByText('Applied base template: ' + baseName).waitFor();
    assert.equal(await stage(page, 'Stage 2').getAttribute('aria-selected'), 'true');
    assert.equal(await terrainCard(page).getByLabel(/^Sand Whoops notes/).inputValue(), 'Stage 2 was smoother.');
    await terrainButton(page, 'Sand Whoops', 'Good').waitFor();
    assert.equal(await lfRideTube(page).inputValue(), '1/4');
    await page.getByLabel('Driver feedback for Stage 2').fill('Simulated Stage 2 driver note');
    await button(page, 'Add stage').click();
    await button(page, 'Add').click();
    await page.getByLabel('Driver feedback for Stage 4').fill('Simulated Stage 4 driver note');
    await terrainButton(page, 'Silt', 'Not Set').click();
    await button(terrainCard(page), 'Loss of momentum').click();
    assert.equal(await page.getByText('Corner Handling Diagram', { exact: true }).count(), 0);
    await capture(page, prefix + '-stage-setup');
    await button(page, 'Save Setup').click();
    const saveDialog = page.getByRole('dialog');
    if (await saveDialog.count()) {
      const input = saveDialog.getByRole('textbox').first();
      if (await input.count()) await input.fill('Simulated Desert Test');
      await saveDialog.getByRole('button', { name: /^Save/ }).last().click();
    }
    await button(page, 'Save / Rename').waitFor();
    const classStages = tables.race_setups.filter(row => row.race_class === raceClass && row.setup_type !== 'base_template');
    const savedStage = label => classStages.find(row => row.session_label === label);
    assert.deepEqual(savedTerrain(savedStage('Stage 4')).silt.complaints, [{ symptom: 'Loss of momentum' }]);
    const whoops = savedTerrain(savedStage('Stage 1')).sand_whoops;
    assert.equal(whoops.rating, 'poor');
    assert.deepEqual(whoops.complaints[0], { symptom: 'Rear suspension packing', context: { area: 'Rear', condition: 'Acceleration', speed: 'High' } });
    assert.equal(savedTerrain(savedStage('Stage 2')).sand_whoops.notes, 'Stage 2 was smoother.');
    assert.deepEqual(savedTerrain(savedStage('Stage 3')), {});
    assert.equal(setupValues(classStages.find(row => row.session_label === 'Stage 1')).offroad_lf_compression_1, '2.5');
    assert.equal(setupValues(savedBase).offroad_lf_compression_1, '1/4');
    assert.equal(setupValues(classStages.find(row => row.session_label === 'Stage 2')).offroad_lf_compression_1, '1/4');
    const stageThree = classStages.find(row => row.session_label === 'Stage 3');
    assert.ok(stageThree);
    await stage(page, 'Stage 3').click();
    const screenshot = await page.evaluate(() => document.createElement('canvas').toDataURL('image/png').split(',')[1]);
    await page.locator('#offroad-scan-timing input[type="file"][multiple]').setInputFiles({
      name: 'mock-stage-results.png', mimeType: 'image/png', buffer: Buffer.from(screenshot, 'base64'),
    });
    await page.getByRole('heading', { name: 'Review Scanned Data' }).waitFor();
    await card(page, 'Review Scanned Data').getByText('· Stage 3', { exact: true }).waitFor();
    const scheduledFinish = tables.race_schedule[0].finishing_position;
    await button(page, 'Save Session').click();
    await page.getByText('Saved on Stage 3', { exact: false }).waitFor();
    assert.equal(stageThree.timing_data.session_id, stageThree.id);
    assert.equal(stageThree.timing_data.fastest_lap_time, '54.321');
    assert.equal(tables.race_schedule[0].finishing_position, scheduledFinish);
    assert.ok(!classStages.find(row => row.session_label === 'Stage 1').timing_data);
    await captureSection(card(page, 'Timing Data'), prefix + '-timing-data');

    await button(page, 'Open menu').click();
    await menu(page, /^Home/).click();
    await button(page, 'Continue Saved Setup').click();
    await stage(page, 'Stage 1').click();
    await terrainButton(page, 'Sand Whoops', 'Poor').waitFor();
    assert.equal(await terrainCard(page).getByLabel(/^Sand Whoops notes/).inputValue(), 'Rear kicks after the third row of whoops.');
    assert.equal(await page.getByLabel('Driver feedback for Stage 1').inputValue(), 'Simulated Stage 1 driver note');
    assert.equal(await lfRideTube(page).inputValue(), '2.5');
    assert.equal(await page.getByLabel('Setup notes', { exact: true }).inputValue(), 'Check the rocky ridge and recheck pressures before the dry wash.');
    const assist = page.locator('#offroad-setup-assist');
    await button(assist, 'Get Setup Suggestions').click();
    await assist.getByRole('heading', { name: 'Primary Issue', exact: true }).waitFor();
    await assist.getByRole('heading', { name: 'Potential Trade-Offs', exact: true }).waitFor();
    await captureSection(assist, prefix + '-recommendation');
    if (buggy) {
      await button(assist, 'What If?').click();
      await assist.getByLabel('What-if question').fill('What if we reduce rear droop?');
      await button(assist, 'Ask').click();
      await assist.getByRole('region', { name: 'What-if analysis result' }).getByText(/Reducing rear droop may change traction/).waitFor();
      await captureSection(assist.getByRole('region', { name: 'What-if analysis result' }), prefix + '-what-if');
      assert.equal(await lfRideTube(page).inputValue(), '2.5');
      assert.equal(setupValues(savedStage('Stage 1')).offroad_lf_compression_1, '2.5');
      await assist.getByLabel('What-if question').fill('Synthetic quota check');
      await button(assist, 'Ask').click();
      await assist.getByText(/Rookie accounts include 1 Setup Assist/).first().waitFor();
    }
    await stage(page, 'Stage 2').click();
    await terrainButton(page, 'Sand Whoops', 'Good').waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await stage(page, 'Stage 2').click();
    await terrainButton(page, 'Sand Whoops', 'Good').waitFor();
    assert.equal(await terrainCard(page).getByLabel(/^Sand Whoops notes/).inputValue(), 'Stage 2 was smoother.');
    assert.equal(await page.getByLabel('Driver feedback for Stage 2').inputValue(), 'Simulated Stage 2 driver note');

    await page.goto(`${origin}/track-trace?mode=stage`);
    await button(page, 'Start recording').click();
    await button(page, 'Enable motion sensors').click();
    await page.evaluate(async () => {
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 2, y: -3, z: 0 } }));
      window.feedSimulatedFix(-115.998, 0);
      await new Promise(resolve => setTimeout(resolve, 600));
      window.feedSimulatedFix(-115.9979, 20, 34.00004);
      await new Promise(resolve => setTimeout(resolve, 600));
      window.feedSimulatedFix(-115.99775, 25, 34.00014);
    });
    await page.getByText('56 mph', { exact: true }).waitFor();
    assert.equal(await page.getByText('Completed laps').count(), 0);
    await capture(page, prefix + '-live-stage-recording');
    await page.evaluate(() => window.feedSimulatedFix(-115.9977, 0, 34.00018));
    await button(page, 'End recording').click();
    await page.getByRole('heading', { name: 'Stage recording review' }).waitFor();
    await page.getByRole('img', { name: 'Recorded GPS geometry preview' }).waitFor();
    await capture(page, prefix + '-stage-recording-review', true);
    await button(page, 'Save recording').click();
    await page.getByText('Recording saved.', { exact: true }).waitFor();
    const recorded = tables.track_trace_stage_recordings.find(row => row.race_class === raceClass);
    assert.equal(recorded.setup_id, null);
    assert.ok(recorded.samples.length >= 3);
    await page.getByRole('button', { name: / · \d\d:\d\d:\d\d$/ }).click();
    const stageFour = classStages.find(row => row.session_label === 'Stage 4');
    await page.getByLabel('Event and stage').selectOption(stageFour.id);
    await button(page, 'Save stage link').click();
    await page.getByText('Stage link saved.', { exact: true }).waitFor();
    await button(page, 'Close review').click();
    await page.getByRole('button', { name: / · \d\d:\d\d:\d\d$/ }).click();
    assert.equal(await page.getByLabel('Event and stage').inputValue(), stageFour.id);
    await page.goto(origin + '/app');
    await button(page, 'Open menu').click();
    await menu(page, /^Home/).click();
    await button(page, 'Continue Saved Setup').click();
    await stage(page, 'Stage 4').click();
    await page.locator('#offroad-setup-assist').getByText('1 Track Trace recording linked to Stage 4.', { exact: true }).waitFor();
    await button(page.locator('#offroad-setup-assist'), 'Get Setup Suggestions').click();
    await page.locator('#offroad-setup-assist').getByText(/^Telemetry evidence:.*maximum speed/).waitFor();
    await captureSection(page.locator('#offroad-setup-assist'), prefix + '-linked-assist');
  }
  await page.goto(origin + '/app');
  await switchVehicle(page, 'Class 10', 'Trophy Truck');
  await page.goto(origin + '/track-trace?mode=stage');
  await page.getByRole('button', { name: / · \d\d:\d\d:\d\d$/ }).click();
  const truckRecording = tables.track_trace_stage_recordings.find(row => row.race_class === 'Trophy Truck');
  assert.equal(await page.getByLabel('Event and stage').inputValue(), truckRecording.setup_id);
  assert.equal(tables.race_schedule.length, 1);
  assert.equal(new Set(tables.race_setups.filter(row => row.session_label === 'Stage 1').map(row => row.race_weekend_id)).size, 2);
  assert.deepEqual(owner.errors, []);
  await owner.context.close();
  console.log(`${width}x${height} passed all seven terrain rating cycles, complaint context, notes, stage and class isolation, baseline protection, and linked Track Trace in both notebooks.`);
} catch (error) {
  const page = browser.contexts().at(-1)?.pages().at(-1);
  if (page) {
    console.error((await page.locator('body').innerText({ timeout: 3000 }).catch(() => '')).slice(0, 2400));
    await page.screenshot({ path: resolve(output, 'debug-failure.png'), timeout: 5000 }).catch(() => {});
  }
  throw error;
} finally { await browser.close(); server?.close(); }
