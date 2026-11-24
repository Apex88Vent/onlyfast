import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [baseline, candidate] = process.argv.slice(2);
assert(baseline && candidate, 'Pass baseline and candidate build directories');
const { chromium, webkit } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href : 'playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
const backend = 'thpyjvwtfvfxiufchrxn';
const user = { id: '33333333-3333-4333-8333-333333333333', email: 'fixture@onlyfast.invalid', aud: 'authenticated',
  role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: { onboarding_completed: true } };
const expires = 4102444800;
const session = { user, expires_at: expires, expires_in: 3600, refresh_token: 'fixture-only',
  access_token: `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires })).toString('base64url')}.fixture` };
const wait = millis => new Promise(resolve => setTimeout(resolve, millis));
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  // The application keeps absolute asset paths. Each browser context below
  // passes its build as a request header, including on history navigation.
  const directory = request.headers['x-onlyfast-build'] === 'baseline' ? baseline : candidate;
  const path = extname(url.pathname) ? url.pathname.slice(1) : 'index.html';
  if (!/^[\w./-]+$/.test(path) || path.split('/').includes('..')) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(resolve(directory, path));
    response.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

async function open(browser, { build = 'candidate', platform = 'android', initMs = 60, offeringMs = 100, membershipMs = 40,
  slowBridge = false, plan = 'free', entry = 'profile', offline = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: platform !== 'web', isMobile: platform !== 'web',
    userAgent: platform === 'ios' ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 MedianIOS' :
      platform === 'android' ? 'Mozilla/5.0 (Linux; Android 15; Pixel 7; wv) AppleWebKit/537.36 Chrome/143 Mobile Safari/537.36 MedianAndroid' : undefined });
  const page = await context.newPage();
  const errors = [];
  const timings = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.text().startsWith('[OnlyFast paywall timing]')) {
      const [, data] = message.args();
      if (data) void data.jsonValue().then(value => timings.push(value)).catch(() => {});
    }
  });
  let syncs = 0;
  let storePlan = plan;
  const membership = () => storePlan === 'free' ? null : { user_id: user.id, plan: storePlan, status: 'active',
    subscription_source: 'revenuecat', revenuecat_expires_at: '2099-01-01T00:00:00Z', revenuecat_store: 'app_store' };
  await context.routeWebSocket(/.*/, socket => socket.close());
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue({ headers: { ...request.headers(), 'x-onlyfast-build': build } });
    if (url.hostname !== `${backend}.supabase.co`) return route.abort('blockedbyclient');
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    let json = [];
    if (url.pathname.endsWith('/get_active_race_class_state')) json = { active_class: 'Winged Sprint', active_discipline: 'dirt-oval',
      tier: plan === 'teams' ? 'team' : plan === 'free' ? 'rookie' : plan, can_change: false, unlimited: plan === 'teams',
      onboarding_step: 'complete', onboarding_race_class: 'Winged Sprint', onboarding_discipline: 'dirt-oval' };
    else if (url.pathname === '/auth/v1/token') json = session;
    else if (url.pathname === '/auth/v1/user') json = user;
    else if (url.pathname.endsWith('/user_subscriptions')) { await wait(membershipMs); json = membership(); }
    else if (/\/(get_onlyfast_test_tier|beta_tester_accounts)$/.test(url.pathname)) json = null;
    else if (url.pathname.endsWith('/sync-revenuecat-subscription')) { syncs++; json = { synced: true }; }
    return route.fulfill({ status: 200, headers, json });
  });
  await page.addInitScript(({ backend, session, platform, initMs, offeringMs, slowBridge, offline }) => {
    localStorage.setItem(`sb-${backend}-auth-token`, JSON.stringify(session));
    const calls = [];
    const taps = [];
    const fixture = window.upgradeFixture = { calls, taps, offline };
    addEventListener('click', event => {
      const text = event.target.closest('button, a')?.textContent.trim();
      if (/^Upgrade to Pro$|^Unlock Pro$|^View Pro and Teams subscriptions$|^View Plans$|^Open store subscriptions$|^Try again$/.test(text)) {
        taps.push({ text, at: performance.now() });
      }
    }, true);
    if (platform === 'web') return;
    let initialized = !slowBridge;
    const delay = millis => new Promise(resolve => setTimeout(resolve, millis));
    const record = name => calls.push({ name, at: performance.now() });
    const bridge = { deviceInfo: async () => ({ appVersion: '1.0.2', appBuild: 63, installationId: 'MUST_NOT_APPEAR' }),
      revenueCat: {
        isInitialized: async () => { record('isInitialized'); return { initialized, apiKey: platform === 'android' ? 'goog_fixture' : 'appl_fixture' }; },
        configure: async () => { record('configure'); await delay(initMs); initialized = true; return { success: true }; },
        login: async () => { record('login'); await delay(initMs); return { success: true }; },
        logout: async () => ({ success: true }),
        getOfferings: async () => { record('offerings'); await delay(offeringMs); return { identifiers: ['$rc_monthly', '$rc_custom_teams_monthly'] }; },
        presentPaywall: async () => {
          record('present');
          if (fixture.offline) throw { code: 'NETWORK_ERROR', message: 'Fixture offline' };
          return new Promise(resolve => { fixture.finish = resolve; });
        },
        restorePurchases: async () => { record('restore'); return { success: true }; },
      },
    };
    if (slowBridge) setTimeout(() => { window.median = bridge; window.median_library_ready?.(); }, 400);
    else window.median = bridge;
  }, { backend, session, platform, initMs, offeringMs, slowBridge, offline });
  await page.goto(`${origin}/${entry === 'legacy' ? 'pricing' : 'app'}?paywallTiming=1`, { waitUntil: 'domcontentloaded' });
  if (entry !== 'legacy') {
    await page.getByRole('button', { name: 'Parts Reference', exact: true }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: /^Account menu for/ }).click();
  }
  const measure = () => page.evaluate(() => {
    const { calls, taps } = window.upgradeFixture;
    const present = calls.find(call => call.name === 'present');
    return { calls: calls.map(call => call.name), firstTapToRequestMs: Math.round(present.at - taps[0].at),
      lastTapToRequestMs: Math.round(present.at - taps.at(-1).at) };
  });
  const present = (count = 1) => page.waitForFunction(count => window.upgradeFixture.calls.filter(call => call.name === 'present').length >= count, count);
  const cancel = () => page.evaluate(() => window.upgradeFixture.finish({ success: false, error: { message: 'User cancelled' } }));
  return { context, page, measure, present, cancel, errors, timings, get syncs() { return syncs; }, pay: () => { storePlan = 'pro'; } };
}

const chromiumBrowser = await chromium.launch({ executablePath: process.env.ONLYFAST_CHROMIUM || undefined, headless: true });
let webkitBrowser;
const results = [];
try {
  for (const sample of [{ name: 'warm', runs: 3 }, { name: 'cold bridge', runs: 1, slowBridge: true },
    { name: 'slow fixtures', runs: 1, initMs: 180, offeringMs: 300, membershipMs: 450 }]) {
    for (const build of ['baseline', 'candidate']) {
      for (let trial = 0; trial < sample.runs; trial++) {
        const run = await open(chromiumBrowser, { ...sample, build });
        const upgrade = run.page.getByRole('menuitem', { name: 'Upgrade to Pro', exact: true });
        if (build === 'baseline') await upgrade.click();
        else await upgrade.evaluate(button => { button.click(); button.click(); });
        if (build === 'baseline') {
          await run.page.getByRole('button', { name: 'Unlock Pro', exact: true }).click();
          assert.equal(new URL(run.page.url()).pathname, '/pricing');
        } else {
          await run.page.getByText('Opening store subscriptions…', { exact: true }).waitFor();
          assert.equal(new URL(run.page.url()).pathname, '/app');
        }
        await run.present();
        const metrics = await run.measure();
        if (build === 'candidate') {
          assert.equal(metrics.calls.filter(call => /login|configure/.test(call)).length, 1);
          assert.equal(metrics.calls.includes('offerings'), false);
          assert.equal(metrics.calls.filter(call => call === 'present').length, 1);
        }
        await run.cancel();
        if (build === 'candidate') {
          await run.page.getByRole('dialog', { name: 'Store subscriptions' }).waitFor({ state: 'hidden' });
          assert(run.timings.some(timing => timing.outcome === 'cancelled'));
          assert.doesNotMatch(JSON.stringify(run.timings), /MUST_NOT_APPEAR|fixture-only|33333333/);
        }
        assert.equal(run.syncs, 0);
        assert.deepEqual(run.errors, []);
        results.push({ scenario: sample.name, build, ...metrics });
        await run.context.close();
      }
    }
  }
  {
    const run = await open(chromiumBrowser, { entry: 'settings', offline: true });
    await run.page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
    await run.page.evaluate(() => window.median_app_resumed?.());
    await run.page.getByRole('button', { name: 'View Pro and Teams subscriptions' }).click();
    const dialog = run.page.getByRole('dialog', { name: 'Store subscriptions' });
    await dialog.getByText(/Could not open store subscriptions/).waitFor();
    assert(run.timings.some(timing => timing.lifecycle === 'resume-observed'));
    await run.page.evaluate(() => { window.upgradeFixture.offline = false; });
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await run.present(2);
    await run.cancel();
    await dialog.waitFor({ state: 'hidden' });
    await run.page.getByRole('button', { name: 'Restore Purchases', exact: true }).click();
    await run.page.getByText(/No active store subscription was found/).waitFor();
    assert.equal(run.syncs, 1);
    assert.equal(new URL(run.page.url()).pathname, '/app');
    await run.context.close();
  }
  for (const plan of ['pro', 'teams']) {
    const run = await open(chromiumBrowser, { plan, entry: 'legacy' });
    await run.page.getByRole('dialog', { name: 'Store subscriptions' }).getByText(/access is active/).waitFor();
    await run.page.getByRole('link', { name: 'Manage store subscription' }).waitFor();
    assert.equal(await run.page.evaluate(() => window.upgradeFixture.calls.some(call => call.name === 'present')), false);
    await run.context.close();
  }
  {
    webkitBrowser = await webkit.launch({ headless: true });
    const run = await open(webkitBrowser, { platform: 'ios' });
    await run.page.getByRole('menuitem', { name: 'Upgrade to Pro', exact: true }).click();
    await run.present();
    assert.equal(run.syncs, 0);
    run.pay();
    await run.page.evaluate(() => window.upgradeFixture.finish({ success: true }));
    await run.page.getByText('Your subscription is active.', { exact: true }).waitFor();
    // The existing membership lifecycle can also refresh an active member.
    assert(run.syncs >= 1);
    await run.context.close();
  }
  {
    const run = await open(chromiumBrowser, { platform: 'web' });
    await run.page.getByRole('menuitem', { name: 'Upgrade to Pro', exact: true }).click();
    await run.page.getByRole('heading', { name: 'Choose Your OnlyFast Plan' }).waitFor();
    await run.page.getByRole('button', { name: 'Unlock Pro', exact: true }).click();
    await run.page.locator('stripe-buy-button').waitFor({ state: 'attached' });
    assert.equal(new URL(run.page.url()).pathname, '/pricing');
    assert.equal(await run.page.evaluate(() => window.upgradeFixture.calls.length), 0);
    await run.context.close();
  }
  console.log(JSON.stringify({ timings: results, additional: ['Settings', 'network retry', 'resumed callback', 'restore', 'existing Pro', 'existing Teams', 'iOS WebKit', 'verified purchase', 'Stripe web checkout'] }, null, 2));
} finally {
  await webkitBrowser?.close();
  await chromiumBrowser.close();
  server.close();
}
