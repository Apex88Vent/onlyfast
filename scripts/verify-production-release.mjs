import { retainOpenSessions } from './open-session-assets.mjs';
import { retryBuiltImports } from './retry-built-imports.mjs';
// Builds and inspects the actual production module graph. Never deploys or changes flags.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, loadEnv } from 'vite';
import { retainTulsaApp } from './retain-tulsa-app.mjs';
import { fetchPersonalBetaPreview, personalBetaEntry } from '../server/personalBetaPreview.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const forbiddenModules = /\/(?:qa|native)\/|\/src\/(?:lib\/(?:releaseNativeBilling|releaseNativeTransport|nativeCatalogDiagnostic|testingEnvironment)|pages\/(?:Marketing2027Review|PublicHomeReview|NativeSubscriptionTest|OnboardingPreview|RookieAdSlotPreview)|testingEntry|agencyBetaEntry|accountBetaEntry)\.[cm]?[jt]sx?$/;
const qaContent = /(?:127\.0\.0\.1|localhost):(?:54321|54322|8086)|ngrok-free\.dev|trycloudflare\.com|ONLYFAST_QA_|OnlyFast2027QA|5ea2a2af-876a-42bb-84cc-4e4319a90a7e|998ee471-0dab-412c-b196-4731c0c46278/;
const experimentalAdBridge = /onlyfastAdmob|onlyfastAdOpportunity|onlyfast-admob-v1-android-release/;
const testing2027 = /onlyfast-2027\.invalid|get_onlyfast_2027_environment|onlyfast-2027-account-bridge|claim-2027-sportsman-trial/;
const production2027Rpcs = /get_onlyfast_2027_(?:release_controls|billing_status|account_access|setup_edit_state)\b/g;
const allow2027 = () => process.env.ONLYFAST_2027_RELEASE_CANDIDATE === 'true';

function verifyNoTestingData(text, file, release2027) {
  assert.ok(!testing2027.test(text), `2027 preview code in ${file}`);
  // Some pre-existing components compare the fixed testing hostname. It must
  // never be used in an HTTP request, auth configuration, or bundled credential.
  for (const hit of text.matchAll(/.{0,8}https:\/\/mfzajhnfonrfuiwxgvhe\.supabase\.co.{0,8}/g)) {
    assert.match(hit[0], /(?:===|!==|==|!=)["']https:|\.co["'](?:===|!==|==|!=)/, `Testing backend in ${file}`);
  }
  if (!release2027) assert.ok(!/get_onlyfast_2027_/.test(text.replace(production2027Rpcs, '')), `Unexpected 2027 RPC in ${file}`);
}

export function verifyReleaseOutput(output, release2027 = false) {
  const files = [];
  for (const entry of output) {
    if (entry.type === 'chunk') {
      for (const id of Object.keys(entry.modules)) {
        assert.ok(!forbiddenModules.test(id.replaceAll('\\', '/')), `Non-release module: ${path.basename(id)}`);
        if (release2027 && /\/native2027Billing\.ts$/.test(id.replaceAll('\\', '/'))) {
          assert.ok(Object.keys(entry.modules).some(file => file.replaceAll('\\', '/').endsWith('/Subscription2027Plans.tsx')),
            'Keep store billing in the plan screen bundle so open sessions survive deploys');
        }
        assert.ok(release2027 || !/\/native2027Billing\.[jt]s$/.test(id.replaceAll('\\', '/')), `Non-release module: ${path.basename(id)}`);
      }
    }
    const bytes = entry.type === 'chunk' ? entry.code : entry.source;
    const text = typeof bytes === 'string' ? bytes : Buffer.from(bytes).toString('utf8');
    assert.ok(!qaContent.test(text), `QA endpoint or identity in ${entry.fileName}`);
    assert.ok(!experimentalAdBridge.test(text), `Experimental AdMob bridge in ${entry.fileName}`);
    verifyNoTestingData(text, entry.fileName, release2027);
    assert.ok(!entry.fileName.endsWith('.map'), 'Do not publish release source maps');
    files.push({ file: entry.fileName, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  return files;
}

export async function verifyRetainedWebAssets(directory, manifest) {
  const expected = new Set(manifest.deployments.flatMap(deployment => deployment.assets));
  assert.ok(expected.size > 0, 'The retained production asset manifest is empty');
  assert.deepEqual(new Set(Object.keys(manifest.files)), expected, 'Retained asset hashes must match the deployment lists');
  const assetsDirectory = path.join(directory, 'assets');
  assert.ok((await lstat(assetsDirectory)).isDirectory(), 'Expected a regular assets directory');
  for (const [name, sha256] of Object.entries(manifest.files)) {
    assert.match(name, /^[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png|webp|svg|jpe?g|avif)$/i);
    assert.match(sha256, /^[a-f0-9]{64}$/);
    const file = path.join(assetsDirectory, name);
    assert.ok((await lstat(file)).isFile(), `Retained asset is not a regular file: ${name}`);
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'), sha256, `Retained asset changed: ${name}`);
  }
  return expected.size;
}

export function verifyReleaseEnvironment(env) {
  for (const key of ['VITE_SUPABASE_URL', 'VITE_database_URL']) {
    assert.ok(!env[key] || env[key] === 'https://thpyjvwtfvfxiufchrxn.supabase.co', `${key} must target production OnlyFast`);
  }
  assert.ok(!env.VITE_MEDIAN_ADMOB_MODE || ['test', 'android-test', 'production'].includes(env.VITE_MEDIAN_ADMOB_MODE), 'Unknown AdMob mode');
  assert.notEqual(env.VITE_MEDIAN_ADMOB_DIAGNOSTICS, 'true', 'Disable release diagnostic logging');
  if (env.VITE_MEDIAN_ADMOB_ENABLED === 'true' && ['android-test', 'production'].includes(env.VITE_MEDIAN_ADMOB_MODE)) {
    assert.equal(env.VERCEL_ENV, 'production', 'Live ads require production build provenance');
  }
  if (env.VITE_REVENUECAT_ENABLED === 'true') {
    assert.match(env.VITE_REVENUECAT_ANDROID_API_KEY || '', /^goog_[A-Za-z0-9]+$/, 'Android requires its Play public SDK key');
    assert.match(env.VITE_REVENUECAT_IOS_API_KEY || '', /^appl_[A-Za-z0-9]+$/, 'iOS requires its Apple public SDK key');
  }
}

async function inspectStaticFiles(directory, base = directory) {
  const files = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, item.name);
    if (item.isDirectory()) { files.push(...await inspectStaticFiles(target, base)); continue; }
    assert.ok(item.isFile(), 'Release files must not be symbolic links');
    const file = path.relative(base, target).replaceAll('\\', '/');
    assert.ok(!/preview|\.map$|\.env|\.(?:p8|p12|pem|key)$/i.test(file), `Non-release file: ${file}`);
    const bytes = await readFile(target);
    if (/\.(?:js|html|json|txt)$/i.test(file)) {
      const text = bytes.toString('utf8');
      assert.ok(!qaContent.test(text), `QA content in ${file}`);
      assert.ok(!experimentalAdBridge.test(text), `Experimental AdMob bridge in ${file}`);
      verifyNoTestingData(text, file, allow2027());
    }
    files.push({ file, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyReleaseEnvironment({ ...loadEnv('production', root, ''), ...process.env });
  if (process.env.VERCEL_ENV === 'production' && process.env.ONLYFAST_PERSONAL_BETA_ENABLED === 'true') {
    const oidc = process.env.VERCEL_OIDC_TOKEN;
    assert.ok(oidc, 'Production beta gateway requires Vercel OIDC');
    const preview = await fetchPersonalBetaPreview(fetch, oidc);
    assert.ok(preview.ok && preview.headers.get('content-type')?.startsWith('text/html'),
      `Protected beta Preview authorization failed (HTTP ${preview.status})`);
    const entry = personalBetaEntry.exec(await preview.text())?.[1];
    assert.ok(entry, 'Protected beta Preview did not return the reviewed full-app entry');
    const asset = await fetchPersonalBetaPreview(fetch, oidc, entry);
    assert.ok(asset.ok && /javascript/.test(asset.headers.get('content-type') || ''),
      `Protected beta Preview asset check failed (HTTP ${asset.status})`);
    await asset.body?.cancel();
    console.log('Verified Production OIDC access to the protected beta Preview and its app entry.');
  }
  const retained = JSON.parse(await readFile(path.join(root, 'scripts/retained-web-assets.json'), 'utf8'));
  await verifyRetainedWebAssets(path.join(root, 'public'), retained);
  let currentAssets=[];
  await build({ root, mode: 'production', plugins: [retryBuiltImports(), {
    name: 'onlyfast-production-release-check',
    generateBundle(_options, bundle) {
      const output = Object.values(bundle);
      verifyReleaseOutput(output, allow2027());
      currentAssets=output.map(item=>item.fileName);
      const entry = output.find(file => file.type === 'chunk' && file.isEntry);
      assert.ok(entry && Object.keys(entry.modules).some(id => id.endsWith('/src/components/SetupDashboard.tsx')),
        'The core dashboard must ship in the production entry');
    },
  }] });
  const retainedCount = await verifyRetainedWebAssets(path.join(root, 'dist'), retained);
  const dist = path.join(root, 'dist');
  if (process.env.VERCEL_ENV === 'production') {
    assert.ok(allow2027(), 'The approved Tulsa release configuration is required');
    const manifest = JSON.parse(await readFile(path.join(root, 'docs/ONLYFAST_TULSA_2027_RELEASE_MANIFEST.json'), 'utf8'));
    await retainTulsaApp(dist, manifest);
    await retainOpenSessions(dist,currentAssets,{oidc:process.env.VERCEL_OIDC_TOKEN});
  } else if (process.env.VERCEL_ENV === 'preview') {
    // Previews stay entirely on their own build.
    await copyFile(path.join(dist, 'index.html'), path.join(dist, 'app-shell.html'));
    await copyFile(path.join(dist, 'index.html'), path.join(dist, 'public-home.html'));
  }
  const files = await inspectStaticFiles(dist);
  const directory = path.join(root, 'tmp/final-production-release');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'web-build-manifest.json'), JSON.stringify({
    checkedAt: new Date().toISOString(), mode: 'production', files,
    note: 'Local build verification only. Store artifacts, native privacy and deployment configuration require separate evidence.',
  }, null, 2) + '\n');
  console.log(`Release output verified: ${files.length} files, including ${retainedCount} retained assets; manifest: tmp/final-production-release/web-build-manifest.json`);
}
