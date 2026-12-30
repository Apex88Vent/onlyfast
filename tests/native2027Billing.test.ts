import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { NativePurchaseController, NativePurchaseError, type NativeResult } from '../src/lib/nativePurchaseController.ts';
import { hasBilling2027ProviderSubscription, type Billing2027Status } from '../src/lib/billing2027State.ts';
import type { Native2027PackageId } from '../src/lib/subscription2027Catalog.ts';
import { isNative2027QaContext } from '../src/lib/nativeEnvironment.ts';
import { loadConfigFromFile } from 'vite';

const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const expected = ['$rc_custom_sportsman_monthly', '$rc_monthly', '$rc_annual', '$rc_custom_factory_monthly'];
const empty = { user_id: uid, provider: null, tier: 'rookie', status: null, expires_at: null, server_now: '2027-01-10T00:00:00Z' } as Billing2027Status;
const paid = { ...empty, provider: 'revenuecat', tier: 'pro', status: 'active', expires_at: '2027-02-10T00:00:00Z' } as const;
const source = ts.transpileModule(readFileSync(new URL('../src/lib/native2027Billing.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.ONLYFAST_2027_RELEASE', 'false'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness(supportsDirectPurchase = true) {
  const calls: string[] = [];
  const markers = new Map<string, string>();
  const auth = new Set<(event: string, session: { user: { id: string } }) => void>();
  let available = true;
  let identifiers = [...expected];
  let legacyPaid = false;
  let reconcile = async (): Promise<Billing2027Status> => empty;
  let store = async (): Promise<NativeResult> => ({ success: true });
  const controller = new NativePurchaseController(async () => ({
    isInitialized: async () => ({ initialized: false }),
    configure: async ({ appUserID }) => { calls.push('identify:' + appUserID); return { success: true }; },
    login: async () => ({ success: true }), logout: async () => ({ success: true }),
    getOfferings: async () => { calls.push('offerings'); return { identifiers }; },
    purchase: supportsDirectPurchase ? async ({ identifier }) => { calls.push('purchase:' + identifier); return store(); } : undefined,
    presentPaywall: async () => { throw Error('A generic paywall must never replace the chosen product'); },
    restorePurchases: async () => { calls.push('restore'); return store(); },
  }), () => 'appl_fixture', () => available);
  const modules: Record<string, unknown> = {
    './supabase': { supabase: { auth: { onAuthStateChange: (cb: typeof auth extends Set<infer F> ? F : never) => {
      auth.add(cb); return { data: { subscription: { unsubscribe: () => auth.delete(cb) } } };
    } } } },
    './nativePurchases': { isNative2027BillingQa: () => available, identifyNative2027BillingUser: (id: string) => controller.setUser(id), nativePurchases: controller },
    './nativePurchaseController': { NativePurchaseError },
    './billing2027State': { hasBilling2027ProviderSubscription },
    './subscription2027Catalog': { NATIVE_2027_PACKAGE_IDS: { sportsman: expected[0], proMonthly: expected[1], proAnnual: expected[2], factory: expected[3] } },
    './subscription': { fetchUserSubscription: async () => ({ active: legacyPaid }), isActivePaidRow: (row: { active: boolean }) => row.active },
    './subscription2027Billing': { reconcileNative2027: async (id: string) => { assert.equal(id, uid); calls.push('sync'); return reconcile(); } },
  };
  const exports: typeof import('../src/lib/native2027Billing.ts') = {} as never;
  const storage = { getItem: (key: string) => markers.get(key), setItem: (key: string, value: string) => markers.set(key, value), removeItem: (key: string) => markers.delete(key) };
  new Function('require', 'exports', 'localStorage', source)((key: string) => modules[key], exports, storage);
  return {
    run: (action: 'purchase' | 'restore' | 'refresh', identifier: Native2027PackageId = '$rc_monthly', observer?: (s:string)=>void) =>
      exports.runNative2027Billing(uid, action, action === 'purchase' ? identifier : undefined, observer), calls, markers,
    setAvailable: (value: boolean) => { available = value; },
    setPackages: (value: string[]) => { identifiers = value; },
    setLegacyPaid: () => { legacyPaid = true; },
    setReconcile: (fn: typeof reconcile) => { reconcile = fn; },
    setStore: (fn: typeof store) => { store = fn; },
    switchUser: (id: string) => { for (const callback of auth) callback('SIGNED_IN', { user: { id } }); },
  };
}

test('a disabled QA context or server authorization stops both actions before native identity or billing', async () => {
  const local = harness();
  local.setAvailable(false);
  await assert.rejects(local.run('purchase'), /signed OnlyFast/);
  assert.deepEqual(local.calls, []);
  local.setAvailable(true);
  local.setReconcile(async () => { throw new Error('Server denied'); });
  await assert.rejects(local.run('purchase'), /Server denied/);
  await assert.rejects(local.run('restore'), /Server denied/);
  assert.deepEqual(local.calls, ['sync', 'sync']);
});

test('the stock controller rejects legacy, partial, duplicated or extra packages before purchase or restore', async () => {
  for (const packages of [[expected[1], '$rc_custom_teams_monthly'], expected.slice(0, 3), [...expected.slice(0, 3), expected[0]], [...expected, '$rc_team']]) {
    const local = harness();
    local.setPackages(packages);
    await assert.rejects(local.run('purchase'), /expected store plans are unavailable/);
    await assert.rejects(local.run('restore'), /expected store plans are unavailable/);
    assert(!local.calls.some(call => call.startsWith('purchase:')) && !local.calls.includes('restore'));
    assert.equal(local.markers.size, 0);
  }
});

test('native purchase waits for Phase 3F confirmation and a rapid restore tap cannot open a second action', async () => {
  const local = harness();
  const opened = Promise.withResolvers<void>();
  const purchase = Promise.withResolvers<NativeResult>();
  local.setStore(() => { opened.resolve(); return purchase.promise; });
  const result = local.run('purchase');
  await opened.promise;
  assert.equal(local.calls[0], 'sync');
  assert.equal(local.calls.at(-1), 'purchase:$rc_monthly');
  assert.equal(local.markers.size, 1);
  await assert.rejects(local.run('restore'), /already in progress/);
  local.setReconcile(async () => paid);
  purchase.resolve({ success: true });
  assert.deepEqual(await result, { message: 'OnlyFast verified your store membership.', verified: true });
  assert.equal(local.calls.at(-1), 'sync');
  assert.equal(local.markers.size, 0);
});

test('a duplicate purchase is blocked for provider-verified or existing legacy access, while restore can reconcile', async () => {
  const local = harness();
  local.setReconcile(async () => paid);
  assert.match((await local.run('purchase')).message, /already has a subscription/);
  assert.deepEqual(local.calls, ['sync']);
  assert.equal((await local.run('restore')).verified, true);
  assert.deepEqual(local.calls.slice(-3), ['offerings', 'restore', 'sync']);
  local.setReconcile(async () => empty);
  local.setLegacyPaid();
  assert.match((await local.run('purchase')).message, /original provider/);
  assert(!local.calls.some(call => call.startsWith('purchase:')));
});

test('cancel and known store failure release the lock without syncing; pending waits for provider evidence', async () => {
  const local = harness();
  local.setStore(async () => ({ success: false, error: { code: '1' } }));
  assert.deepEqual(await local.run('purchase'), { message: 'Store action canceled.', verified: false });
  assert.equal(local.calls.at(-1), 'purchase:$rc_monthly');
  assert.equal(local.markers.size, 0);
  local.setStore(async () => ({ success: false, error: { code: '99', message: 'Store error' } }));
  await assert.rejects(local.run('purchase'), /Store error/);
  assert.equal(local.markers.size, 0);
  local.setStore(async () => ({ success: false, error: { code: '20' } }));
  assert.match((await local.run('purchase')).message, /pending/);
  assert.equal(local.markers.size, 1);
  assert.match((await local.run('purchase')).message, /awaiting server/);
  const delayed = await local.run('refresh');
  assert.match(delayed.message, /awaiting server/);
  assert.equal(delayed.pending,true);
  assert.equal(delayed.verified,false);
  local.setReconcile(async () => paid);
  assert.equal((await local.run('refresh')).verified, true);
  assert.equal(local.markers.size, 0);
  assert.equal(local.calls.filter(call => call === 'purchase:$rc_monthly').length, 3);
});

test('restore with delayed reconciliation leaves the account free of a new checkout lock', async () => {
  const local = harness();
  local.setStore(async () => { local.setReconcile(async () => { throw new Error('Webhook delay'); }); return { success: true }; });
  assert.match((await local.run('restore')).message, /awaiting server/);
  assert.equal(local.markers.size, 0);
  await assert.rejects(local.run('refresh'), /Webhook delay/);
  local.setReconcile(async () => paid);
  assert.equal((await local.run('refresh')).verified, true);
  assert.equal(local.calls.filter(call => call === 'restore').length, 1);
});

test('each selection invokes Median purchase with exactly that package and never substitutes a paywall', async () => {
  for (const identifier of expected as Native2027PackageId[]) {
    const local = harness();
    local.setStore(async () => ({ success: false, error: { code: '1' } }));
    assert.equal((await local.run('purchase', identifier)).message, 'Store action canceled.');
    assert.deepEqual(local.calls, ['sync', 'identify:' + uid, 'offerings', 'purchase:' + identifier]);
  }
  const unsupported = harness(false);
  await assert.rejects(unsupported.run('purchase'), /Update OnlyFast/);
  assert.equal(unsupported.markers.size, 0);
  assert.equal((await unsupported.run('restore')).verified, true);
});

test('a restore with no receipt leaves purchase available and cannot erase an existing pending purchase', async () => {
  const local = harness();
  assert.match((await local.run('restore')).message, /no active store subscription/);
  assert.equal(local.markers.size, 0);
  local.setStore(async () => ({ success: false, error: { code: '20' } }));
  assert.match((await local.run('purchase')).message, /pending/);
  local.setStore(async () => ({ success: true }));
  assert.match((await local.run('restore')).message, /awaiting server/);
  assert.equal(local.markers.size, 1);
});

test('switching accounts, including A to B to A, stops native callbacks before a second sync', async () => {
  const local = harness();
  local.setStore(async () => { local.switchUser(other); local.switchUser(uid); return { success: true }; });
  await assert.rejects(local.run('purchase'), /account or store environment changed/);
  assert.equal(local.calls.filter(call => call === 'sync').length, 1);
  assert.equal(local.markers.size, 1);
});

test('QA runtime requires the configured origin, platform, testing backend and signed-build UA marker', () => {
  const descriptors = ['window', 'navigator'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const backend = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
  const origin = 'https://native-qa.example.invalid';
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin, search: '?nativeApp=true' } } });
    const userAgent = { userAgent: 'iPhone MedianIOS', maxTouchPoints: 1 };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: userAgent });
    assert.equal(isNative2027QaContext('ios', origin, backend), false);
    userAgent.userAgent += ' OnlyFast2027QA';
    assert.equal(isNative2027QaContext('ios', origin, backend), true);
    assert.equal(isNative2027QaContext('android', origin, backend), false);
    assert.equal(isNative2027QaContext('ios', 'https://wrong.example.invalid', backend), false);
    assert.equal(isNative2027QaContext('ios', origin, 'https://thpyjvwtfvfxiufchrxn.supabase.co'), false);
    assert.equal(isNative2027QaContext(undefined, origin, backend), false);
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('QA build config rejects production, agency, ordinary origins and wrong native keys', async () => {
  const settings = {
    VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'develop/onlyfast-2027', VITE_ONLYFAST_2027_APP: 'true',
    VITE_ONLYFAST_2027_AGENCY_BETA: 'false', VITE_ONLYFAST_2027_ACCOUNT_BETA: 'false',
    ONLYFAST_2027_NATIVE_QA_PLATFORM: 'ios', ONLYFAST_2027_NATIVE_QA_ORIGIN: 'https://native-qa.example.invalid',
    ONLYFAST_2027_NATIVE_QA_REVENUECAT_KEY: 'appl_fixture',
  };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, settings);
    const config = () => loadConfigFromFile({ command: 'build', mode: 'onlyfast-2027' });
    const result = await config();
    assert.equal(result?.config.define?.['import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM'], '"ios"');
    assert.equal(result?.config.define?.['import.meta.env.VITE_REVENUECAT_ENABLED'], '"false"');
    for (const [key, value, pattern] of [
      ['VERCEL_ENV', 'production', /preview-only/],
      ['VITE_ONLYFAST_2027_AGENCY_BETA', 'true', /non-agency Preview/],
      ['VITE_ONLYFAST_2027_ACCOUNT_BETA', 'true', /non-agency Preview/],
      ['ONLYFAST_2027_NATIVE_QA_ORIGIN', 'https://onlyfast.app', /dedicated HTTPS/],
      ['ONLYFAST_2027_NATIVE_QA_REVENUECAT_KEY', 'goog_fixture', /public RevenueCat key/],
    ]) {
      Object.assign(process.env, settings, { [key]: value as string });
      await assert.rejects(config(), pattern as RegExp);
    }
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('throwing diagnostics never interrupt purchase, change the selected package or retry a charge', async () => {
  const local = harness();
  let reads=0;
  local.setReconcile(async()=>++reads===1?empty:paid);
  const stages:string[]=[];
  const r=await local.run('purchase','$rc_annual',s=>{ stages.push(s); throw Error('diagnostics failed'); });
  assert.equal(r.verified,true);
  assert.deepEqual(local.calls.filter(x=>x.startsWith('purchase:')),['purchase:$rc_annual']);
  assert.equal(reads,2);
  assert(stages.includes('paywall-request'));
});
test('post-store verification failure stays pending with a broken observer', async () => {
  const local = harness();
  let reads=0;
  local.setReconcile(async()=>{ if (++reads===1) return empty; throw Error('offline'); });
  const stages:string[]=[];
  const r=await local.run('purchase','$rc_monthly',s=>{ stages.push(s); throw Error('offline'); });
  assert(r.pending);
  assert.equal(stages.at(-1),'verification-error');
  assert.equal(local.calls.filter(x=>x.startsWith('purchase:')).length,1);
});
