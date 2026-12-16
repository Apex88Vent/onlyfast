// Mobile checks against the real app with a local-only, simulated backend and GPS.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href : 'playwright');
let origin = process.env.ONLYFAST_LAYOUT_URL;
let server;
if (!origin) {
  const root = resolve('tmp/offroad-beta-public/dist');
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
  const weekend = randomUUID();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(session => {
    localStorage.setItem('onlyfast_cookie_consent', 'declined');
    localStorage.setItem('onlyfast_analytics_consent_preview_v1', 'denied');
    localStorage.setItem('onlyfast-2027-mfzajhnfonrfuiwxgvhe-auth', JSON.stringify(session));
    let watch = null;
    let last = 0;
    Object.defineProperty(navigator, 'geolocation', { value: {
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
    if (url.origin !== backend) return route.abort();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PATCH, DELETE', 'access-control-allow-headers': request.headers()['access-control-request-headers'] || '*' } });
    const method = request.method();
    const object = request.headers().accept?.includes('vnd.pgrst.object');
    const name = url.pathname.split('/').at(-1);
    const args = request.postDataJSON() || {};
    let data = object ? null : [];
    if (url.pathname.startsWith('/auth/')) data = name === 'user' ? user : session;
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
        if (name === 'race_setups' && row.setup_type !== 'base_template') row.race_weekend_id ||= weekend;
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
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} must fit the mobile viewport`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage, timeout: 30000, animations: 'disabled' });
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
const stage = (page, name) => page.getByRole('tab', { name, exact: true });
const menu = (page, name) => page.getByRole('navigation', { name: 'App sections' }).getByRole('button', { name });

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

  const owner = await fixture({ beta: true, onboarding: true });
  const { page, state, tables } = owner;
  const discipline = page.getByRole('button', { name: /^Offroad\/Rally -/ });
  await discipline.waitFor();
  await capture(page, '02-discipline-beta', true);
  await discipline.click();
  await page.getByRole('heading', { name: 'Select Your Car' }).waitFor();
  assert.equal(await page.locator('[aria-label$=" - Coming Soon"][aria-disabled=true]').count(), 27);
  await capture(page, '03-trophy-truck-selection');
  await page.getByRole('button', { name: /^Trophy Truck -/ }).click();
  await button(page, 'Continue with current access').click();
  await button(page, 'Continue Saved Setup').waitFor();
  assert.equal(state.active_class, 'Trophy Truck');
  await button(page, 'Open menu').click();
  await menu(page, /^Base Setups/).click();
  await page.getByLabel('Template Name').fill('Simulated baseline');
  await page.getByRole('button', { name: /^Custom Fields/ }).click();
  await page.getByLabel('New field name').fill('QA reference');
  await button(page, 'Add').click();
  await page.getByLabel('QA reference', { exact: true }).fill('Simulated baseline value');
  await button(page, 'Save Template').click();
  await button(page, 'Update Template').waitFor();
  await page.getByLabel('QA reference', { exact: true }).fill('Simulated edited baseline value');
  await button(page, 'Update Template').click();
  await page.getByText('Updated "Simulated baseline"', { exact: true }).waitFor();
  assert.equal(tables.race_setups.find(row => row.setup_type === 'base_template').custom_fields['QA reference'], 'Simulated edited baseline value');
  await button(page, 'Open menu').click();
  await menu(page, /^Schedule/).click();
  await button(page, 'Add Race').click();
  await page.getByLabel('Start Date').fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel('Track', { exact: false }).last().fill('Simulated Desert Test');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Simulated Desert Test', { exact: true }).first().waitFor();
  assert.equal(tables.race_schedule.length, 1);
  await button(page, 'Open menu').click();
  await menu(page, /^Home/).click();
  await button(page, 'View Data').click();
  await page.getByText('Stage 1', { exact: true }).first().waitFor();
  for (const label of ['Stage 1', 'Stage 2', 'Stage 3']) await stage(page, label).waitFor();
  await page.getByLabel('Event or route name').fill('Simulated Desert Test');
  await page.getByLabel('Driver feedback for Stage 1').fill('Simulated Stage 1 driver note');
  await stage(page, 'Stage 2').click();
  await page.getByLabel('Driver feedback for Stage 2').fill('Simulated Stage 2 driver note');
  await button(page, 'Add stage').click();
  await button(page, 'Add').click();
  await page.getByLabel('Driver feedback for Stage 4').fill('Simulated Stage 4 driver note');
  assert.equal(await page.getByText('Corner Handling Diagram', { exact: true }).count(), 0);
  await capture(page, '04-stage-setup', true);
  await button(page, 'Save Setup').click();
  const saveDialog = page.getByRole('dialog');
  if (await saveDialog.count()) {
    const input = saveDialog.getByRole('textbox').first();
    if (await input.count()) await input.fill('Simulated Desert Test');
    await saveDialog.getByRole('button', { name: /^Save/ }).last().click();
  }
  await button(page, 'Save / Rename').waitFor();
  assert.ok(tables.race_setups.some(row => row.session_label === 'Stage 4'));

  await button(page, 'Open menu').click();
  await menu(page, /^Home/).click();
  await button(page, 'Continue Saved Setup').click();
  await stage(page, 'Stage 1').click();
  assert.equal(await page.getByLabel('Driver feedback for Stage 1').inputValue(), 'Simulated Stage 1 driver note');
  await stage(page, 'Stage 2').click();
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
  await capture(page, '05-live-stage-recording');
  await page.evaluate(() => window.feedSimulatedFix(-115.9977, 0, 34.00018));
  await button(page, 'End recording').click();
  await page.getByRole('heading', { name: 'Stage recording review' }).waitFor();
  await page.getByRole('img', { name: 'Recorded GPS geometry preview' }).waitFor();
  await capture(page, '06-stage-recording-review', true);
  await button(page, 'Save recording').click();
  await page.getByText('Recording saved.', { exact: true }).waitFor();
  assert.equal(tables.track_trace_stage_recordings[0].setup_id, null);
  assert.ok(tables.track_trace_stage_recordings[0].samples.length >= 3);
  await page.getByRole('button', { name: / · \d\d:\d\d:\d\d$/ }).click();
  const stageFour = tables.race_setups.find(row => row.session_label === 'Stage 4');
  await page.getByLabel('Event and stage').selectOption(stageFour.id);
  await button(page, 'Save stage link').click();
  await page.getByText('Stage link saved.', { exact: true }).waitFor();
  await button(page, 'Close review').click();
  await page.getByRole('button', { name: / · \d\d:\d\d:\d\d$/ }).click();
  assert.equal(await page.getByLabel('Event and stage').inputValue(), stageFour.id);
  assert.deepEqual(owner.errors, []);
  await owner.context.close();
  console.log('Mobile browser passed discipline gates, Trophy Truck onboarding, stage setup and simulated open-route save, link, and reopen.');
} catch (error) {
  const page = browser.contexts().at(-1)?.pages().at(-1);
  if (page) {
    console.error((await page.locator('body').innerText({ timeout: 3000 }).catch(() => '')).slice(0, 2400));
    await page.screenshot({ path: resolve(output, 'debug-failure.png'), timeout: 5000 }).catch(() => {});
  }
  throw error;
} finally { await browser.close(); server?.close(); }
