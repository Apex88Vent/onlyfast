// Actual local forms and storage, isolated from hosted accounts.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.ONLYFAST_PLAYWRIGHT_MODULE
  ? pathToFileURL(path.resolve(process.env.ONLYFAST_PLAYWRIGHT_MODULE)).href : 'playwright');
const origin = process.env.ONLYFAST_LAYOUT_URL || 'http://127.0.0.1:8085';
assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const output = path.resolve('tmp/dirt-oval');
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'entry.tsx'), `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import ChassisSetupForm from '/src/components/ChassisSetupForm.tsx';
import { BetaFeaturesContext } from '/src/contexts/betaFeaturesContextValue.ts';
import { buildBetaAccessSnapshot, CLOSED_BETA_ACCESS } from '/src/lib/betaFeatures.ts';
import { buildDirtCustomFields, buildLibraryCustomFields, libraryFieldsFromRow } from '/src/lib/setupLibraryStorage.ts';
import { isLegacyRefinedDirtClass } from '/src/lib/dirtOvalSetupSchemas.ts';
import fixtures from '/tests/fixtures/dirtOvalPreRefinement.json';
import '/src/index.css';
const experimental = buildBetaAccessSnapshot({ user_id: 'local-fixture', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]);
function Review() {
  const id = new URLSearchParams(location.search).get('class') || 'Modified';
  const access = new URLSearchParams(location.search).has('normal') ? CLOSED_BETA_ACCESS : experimental;
  const [data, setData] = useState(() => fixtures.classes[id] ? libraryFieldsFromRow(fixtures.classes[id].base) : id === 'micro_sprint' ? { micro_configuration: 'winged', wing_angle: '24' } : {});
  const save = () => localStorage.setItem('onlyfast-local-dirt-qa-' + id, JSON.stringify((isLegacyRefinedDirtClass(id) ? buildDirtCustomFields : buildLibraryCustomFields)(id, data)));
  const reopen = () => setData(libraryFieldsFromRow({ race_class: id, custom_fields: JSON.parse(localStorage.getItem('onlyfast-local-dirt-qa-' + id)) }));
  return <BetaFeaturesContext.Provider value={{ ...access, loading: false, hasBetaFeature: () => false }}>
    <main className="min-h-screen bg-[#F5F5F7] p-3 sm:p-6"><div className="max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">{id}</h1>
      <div className="flex gap-3 mb-4"><button onClick={save}>Save QA snapshot</button><button onClick={reopen}>Reopen QA snapshot</button></div>
      <ChassisSetupForm raceClass={id} data={data} customFields={[]} onChange={(key, value) => setData(prev => ({ ...prev, [key]: value }))} />
    </div></main>
  </BetaFeaturesContext.Provider>;
}
createRoot(document.getElementById('root')).render(<Review />);
`);
await writeFile(path.join(output, 'review.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dirt oval QA</title></head><body><div id="root"></div><script type="module" src="/tmp/dirt-oval/entry.tsx"></script></body></html>');
let server;
if (process.env.ONLYFAST_LAYOUT_BUILT === '1') {
  const { build } = await import('vite');
  const directory = path.resolve('tmp/dirt-browser-dist');
  await build({ build: { outDir: directory, emptyOutDir: true, rollupOptions: { input: path.join(output, 'review.html') } } });
  server = http.createServer(async (request, response) => {
    try {
      const file = path.resolve(directory, '.' + new URL(request.url, origin).pathname);
      assert(file.startsWith(directory + path.sep));
      response.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
      response.end(await readFile(file));
    } catch { response.statusCode = 404; response.end('Not found'); }
  });
  await new Promise(resolve => server.listen(Number(new URL(origin).port || 80), new URL(origin).hostname, resolve));
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [], hosted = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (new URL(r.url()).hostname.endsWith('.supabase.co')) hosted.push(r.url()); });
    for (const id of ['Modified', 'Sport Mod', 'Pure Stock', 'Sport Compact', 'Midgets', 'Non-Wing Sprint Cars', 'Winged Sprint Cars']) {
      await page.goto(origin + '/tmp/dirt-oval/review.html?class=' + encodeURIComponent(id), { waitUntil: 'domcontentloaded' });
      const total = page.locator('input[id$="-total_weight"]');
      await total.waitFor();
      await total.fill('999');
      const weightKey = id === 'Pure Stock' ? 'weight' : 'corner_weight';
      for (const c of ['lf', 'rf', 'lr', 'rr']) await page.locator('input[id$="-' + c + '_' + weightKey + '"]').fill('');
      assert.equal(await page.getByRole('button', { name: 'Calculate weights' }).isDisabled(), true, 'incomplete weights keep the explicit action disabled');
      await page.locator('input[id$="-session_name"]').fill('Heat 2');
      const event = page.locator('input[id$="-event_name"]');
      if (await event.count()) await event.fill('Fall championship');
      for (const [i, c] of ['lf', 'rf', 'lr', 'rr'].entries()) await page.locator('input[id$="-' + c + '_' + weightKey + '"]').fill(String(100 + i * 10));
      await page.getByRole('button', { name: 'Save QA snapshot' }).click();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await total.waitFor();
      await page.getByRole('button', { name: 'Reopen QA snapshot' }).click();
      assert.equal(await total.inputValue(), '999');
      assert.equal(await page.locator('input[id$="-session_name"]').inputValue(), 'Heat 2');
      if (await event.count()) assert.equal(await event.inputValue(), 'Fall championship');
      await page.getByRole('button', { name: 'Calculate weights' }).click();
      assert.equal(await total.inputValue(), '460');
      const previous = page.locator('details').filter({ hasText: 'Previous sheet values' });
      if (await previous.count()) await previous.locator('summary').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, id + ' overflow');
      const clipped = await page.locator('label').evaluateAll(labels => labels.filter(el => !el.classList.contains('sr-only') && getComputedStyle(el).display !== 'inline' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)).map(el => el.textContent));
      assert.deepEqual(clipped, [], id + ' labels clipped');
      await page.screenshot({ path: path.join(output, id.replaceAll(' ', '-') + '-' + width + '.png'), fullPage: true });
      await page.locator('section').filter({ has: page.locator('input[id$="-lf_' + weightKey + '"]') }).screenshot({ path: path.join(output, id.replaceAll(' ', '-') + '-corners-' + width + '.png') });
      console.log(id + ': ' + width + 'px; no overflow/clipped labels; save/reopen and explicit calculation pass');
    }
    await page.goto(origin + '/tmp/dirt-oval/review.html?normal&class=micro_sprint', { waitUntil: 'domcontentloaded' });
    const wing = page.locator('input[id$="-wing_angle"]');
    const mode = page.locator('select[id$="-micro_configuration"]');
    await wing.waitFor();
    assert.equal(await wing.isEnabled(), true);
    await wing.fill('24');
    await mode.selectOption('non_winged');
    assert.equal(await wing.isDisabled(), true);
    assert.equal(await wing.inputValue(), '24');
    await page.getByRole('button', { name: 'Save QA snapshot' }).click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await wing.waitFor();
    await page.getByRole('button', { name: 'Reopen QA snapshot' }).click();
    assert.equal(await mode.inputValue(), 'non_winged');
    assert.equal(await wing.isDisabled(), true);
    assert.equal(await wing.inputValue(), '24');
    await mode.selectOption('winged');
    assert.equal(await wing.isEnabled(), true);
    assert.equal(await wing.inputValue(), '24');
    console.log('Micro Sprint: ' + width + 'px normal access, disabled wing preservation and reactivation pass');
    for (const id of ['quarter_midget', 'junior_sprint', 'mini_dwarf']) {
      await page.goto(origin + '/tmp/dirt-oval/review.html?normal&class=' + id, { waitUntil: 'domcontentloaded' });
      await page.getByRole('status').waitFor();
      assert.equal(await page.locator('input').count(), 0);
      await page.goto(origin + '/tmp/dirt-oval/review.html?class=' + id, { waitUntil: 'domcontentloaded' });
      await page.locator('input').first().waitFor();
      console.log(id + ': ' + width + 'px normal denied / experimental allowed');
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(hosted, []);
} finally { await browser.close(); if (server) await new Promise(resolve => server.close(resolve)); }
