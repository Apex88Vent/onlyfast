import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import type { Billing2027Status } from '../src/lib/billing2027State.ts';
import { nativeSubscriptionManagementUrl } from '../src/lib/nativeEnvironment.ts';
const require = createRequire(import.meta.url);
const { create, act } = require('react-test-renderer');
const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const base: Billing2027Status = { version: 1, user_id: uid, server_now: '2027-01-25T20:00:00Z', tier: 'sportsman', valid_until: null, provider: null, store: null, interval: null, status: null, expires_at: null, trial_ends_at: null, will_renew: null, promo_claimed_at: null, promo_expires_at: null, claim_window_start: '2027-01-01T08:00:00Z', claim_window_end: '2027-01-31T08:00:00Z', claim_eligible: false, grandfathered: false, protection_status: null, protection_ends_at: null };
const text = (n: any): string => n == null ? '' : typeof n === 'string' ? n : (Array.isArray(n) ? n : n.children || []).map(text).join('');
function harness(production = false, liveWeb = false) {
  let platform: string | null = null;
  let current = uid, native = false, nativeQa = false;
  let offeringSelection = false;
  let reviewRequested = false;
  let reviewGrant: string | null = null;
  let storeAction = async (_id: string, _action: string, _identifier?: string) => ({ message: 'Server verification pending', verified: false });
  let bundle: any = { billing: { ...base }, legacy: null, access: { tier: 'sportsman', selection_required: false, active_class: 'Dwarf Cars' } };
  let read: (id: string) => Promise<any> = async id => { assert.equal(id, current); return structuredClone(bundle); };
  let failClaim = false, failClass = false;
  const calls: string[] = [], auth = new Set<(e: string, s: any) => void>(), cache = new Map<string, any>();
  const user = () => ({ id: current, email: 'racer@example.com', user_metadata: {} });
  const supabase = { auth: { getSession: async () => ({ data: { session: current ? { user: user() } : null } }), getUser: async () => ({ data: { user: user() } }), onAuthStateChange: (cb: any) => { auth.add(cb); return { data: { subscription: { unsubscribe: () => auth.delete(cb) } } }; } }, functions: { invoke: () => { throw Error('No provider or legacy billing function may be invoked'); } } };
  const modules: Record<string, any> = {
    '@/lib/supabase': { supabase, supabaseUrl: liveWeb ? 'https://thpyjvwtfvfxiufchrxn.supabase.co' : 'https://mfzajhnfonrfuiwxgvhe.supabase.co', supabaseKey: 'fixture' },
    '@/lib/subscription2027Billing': { readSubscription2027Account: (id: string) => read(id), claimSportsman2027: async () => { calls.push('claim'); if (failClaim) throw Error('Claim not confirmed'); bundle.billing = { ...bundle.billing, tier: 'sportsman', claim_eligible: false, promo_claimed_at: base.server_now, promo_expires_at: '2027-02-24T20:00:00Z' }; } },
    '@/lib/subscription': { isActivePaidRow: (row: any) => row?.status === 'active', syncMembershipFromSubscription: async () => { calls.push('membership-read'); }, fetchUserSubscription: async () => { throw Error('2027 Settings must use the canonical account reader'); } },
    '@/lib/paymentVisibility': { get hideExternalPayments() { return native; }, get isNativeApp() { return native; }, isMedianIOSApp: false },
    '@/lib/nativeEnvironment': { isMedianUserAgent: () => native, isNative2027QaContext: () => nativeQa, nativePlatform: () => platform, nativeSubscriptionManagementUrl },
    '@/lib/nativePurchases': { nativePurchasesEnabled: production },
    '@/hooks/useRelease2027Controls': { useRelease2027Controls: () => ({ offering_selection: offeringSelection, purchase_ui: offeringSelection }) },
    '@/lib/appleReviewBilling': { canUseAppleReviewBilling: async (id: string) => id === reviewGrant },
    '@/lib/native2027Billing': { runNative2027Billing: (id: string, action: string, identifier?: string) => storeAction(id, action, identifier) },
    '@/lib/activeClass': { changeActiveClass: async (car: string, id: string) => { assert.equal(id, current); calls.push('class:' + car); if (failClass) throw Error('Class not confirmed'); bundle.access = { ...bundle.access, active_class: car, selection_required: false }; } },
    '@/lib/setupLibraryAccess': { getDisciplineSetupClasses: (category: string) => category === 'dirt_oval' ? ['Dwarf Cars', 'Modified'] : [] },
    '@/lib/analytics': { analyticsEnabledInBuild: () => false, trackEvent() {}, trackScreen() {}, enterAnalyticsScreen: () => () => {} },
    '@/lib/nativeAds': { NATIVE_ADS_ROLLOUT_USER_ID: 'unrelated', nativeAds: { suspend: () => () => {}, canViewDiagnostics: () => false } },
    '@/hooks/useBetaFeatures': { useBetaFeatures: () => ({ hasBetaFeature: () => false }) },
    '@/components/NativeSubscriptionControls': { default: () => { throw Error('Legacy native controls must not mount in 2027'); }, __esModule: true },
    './AnalyticsPrivacyControl': { default: () => null, __esModule: true },
    './ClassArtwork': { default: () => React.createElement('span', {}, 'Class artwork'), __esModule: true },
    '@/components/AuthModal': { default: () => null, __esModule: true },
    '@/components/AppleReviewSubscriptions': { default: ({ userId }: { userId: string }) => React.createElement('section', { 'data-review-user': userId }), __esModule: true },
    'react-router-dom': { useNavigate: () => (to: string) => calls.push('navigate:' + to), useSearchParams: () => [new URLSearchParams(reviewRequested ? 'appleReview=1' : '')], Link: ({ to, children, ...props }: any) => React.createElement('a', { href: to, ...props }, children) },
  };
  function load(file: string): any {
    if (cache.has(file)) return cache.get(file);
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').replaceAll('import.meta.env.ONLYFAST_2027_PREVIEW', 'true')
      .replaceAll('import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM', 'qaPlatform()').replaceAll('import.meta.env.ONLYFAST_2027_RELEASE', String(production)).replaceAll('import.meta.env', '({})');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', 'qaPlatform', js)((name: string) => {
      if (name.endsWith('.css')) return {};
      if (name in modules) return modules[name];
      if (name.startsWith('@/') || name.startsWith('.')) {
        const p = name.startsWith('@/') ? name.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
        if ('@/' + p in modules) return modules['@/' + p];
        const candidate = /\.tsx?$/.test(p) ? p : ['.tsx', '.ts'].map(ext => p + ext).find(p => existsSync(new URL('../src/' + p, import.meta.url)));
        if (candidate) return load(candidate);
      }
      return require(name);
    }, mod, mod.exports, () => nativeQa ? 'ios' : '');
    cache.set(file, mod.exports); return mod.exports;
  }
  const components = load('components/Subscription2027Plans.tsx');
  return { components, load, set platform(value: string) { platform = value; }, calls, user, supabase, setRead: (fn: typeof read) => { read = fn; }, get bundle() { return bundle; }, set bundle(value: any) { bundle = value; }, set native(value: boolean) { native = value; }, set failClaim(value: boolean) { failClaim = value; }, set failClass(value: boolean) { failClass = value; }, set nativeQa(value: boolean) { nativeQa = value; }, set offeringSelection(value: boolean) { offeringSelection = value; }, requestReview(id: string | null) { reviewRequested = true; reviewGrant = id; }, setStoreAction(fn: typeof storeAction) { storeAction = fn; }, switchUser(id: string) { current = id; for (const cb of auth) cb('SIGNED_IN', id ? { user: user() } : null); } };
}
async function mounted(run: (h: ReturnType<typeof harness>, mount: (Component: any, props?: any) => Promise<any>) => Promise<void>, production = false, liveWeb = false) {
  const saved = ['window', 'document'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: Object.assign(new EventTarget(), { body: { style: {} } }) });
  const views: any[] = [];
  try { const h = harness(production, liveWeb); await run(h, async (Component, props = {}) => { let v: any; await act(async () => { v = create(React.createElement(Component, props)); }); views.push(v); return v; }); }
  finally { try { await act(async () => { for (const v of views) v.unmount(); }); } finally { for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); } } }
}
const button = (v: any, label: string) => v.root.findAllByType('button').find((b: any) => text(b) === label);

test('Apple review pricing requires the signed-in account grant while launch offering is held', () => mounted(async (h, mount) => {
  h.native = true;
  h.requestReview(uid);
  const view = await mount(h.load('pages/Upgrade.tsx').default);
  assert.equal(view.root.findAllByProps({ 'data-review-user': uid }).length, 1);
  await act(async () => h.switchUser(other));
  assert.equal(view.root.findAllByProps({ 'data-review-user': uid }).length, 0);
  assert.equal(view.root.findAllByProps({ 'data-review-user': other }).length, 0);
  assert(button(view, 'Back to app'));
}));

test('2027 acquisition shows exactly Sportsman, Pro, Factory and canonical prices; no Rookie/Teams choice', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027PlanCards);
  assert.deepEqual(v.root.findAllByType('article').map((n: any) => n.props['data-plan']), ['factory', 'pro', 'sportsman']);
  const s = text(v.toJSON()); for (const price of ['$4.99', '$7.99', '$14.99', '$60/year']) assert(s.includes(price));
  assert(!s.includes('Rookie')); assert(!s.includes('Teams'));
  assert.equal(v.root.findAllByProps({ 'data-plan-action': true }).length, 1);
  assert(v.root.findAllByProps({ 'data-plan-action': true }).every((n: any) => n.props.disabled));
}));

test('signed-in QA plan and account screens reach the stock flow and refresh only server-confirmed membership', () => mounted(async (h, mount) => {
  h.native = true;
  h.nativeQa = true;
  h.setStoreAction(async (id, action, identifier) => {
    assert.equal(id, uid);
    h.calls.push(action);
    if (action === 'purchase') {
      assert.equal(identifier, '$rc_annual');
      return { message: 'Server verification pending', verified: false };
    }
    h.bundle = { ...h.bundle, billing: { ...base, tier: 'pro' }, access: { ...h.bundle.access, tier: 'pro' } };
    return { message: 'Server confirmed Pro', verified: true };
  });
  const v = await mount(h.components.default, { userId: uid });
  assert(button(v, 'Continue').props.disabled);
  assert.equal(v.root.findAllByProps({ 'data-plan-action': true }).length, 1);
  assert.equal(v.root.findAllByType('button').filter((b: any) => text(b) === 'Restore Purchases').length, 1);
  await act(async () => button(v, 'Annual $60/year').props.onClick());
  await act(async () => { button(v, 'Continue with Pro').props.onClick(); button(v, 'Continue with Pro').props.onClick(); });
  assert.deepEqual(h.calls, ['purchase']);
  assert.match(text(v.toJSON()), /Server verification pending/);
  await act(async () => button(v, 'Verify store access').props.onClick());
  assert.deepEqual(h.calls, ['purchase', 'refresh', 'membership-read']);
  assert.match(text(v.toJSON()), /Server confirmed Pro/);
  const account = await mount(h.components.default, { userId: uid, variant: 'account' });
  assert.equal(account.root.findAllByType('button').filter((b: any) => text(b) === 'Restore Purchases').length, 1);
  assert.equal(account.root.findAllByType('a').filter((a: any) => a.props.href === '/upgrade').length, 1);
  assert.equal(account.root.findAllByType('select').length, 0);
  await act(async () => button(account, 'Check subscription').props.onClick());
  assert.deepEqual(h.calls.slice(-2), ['refresh', 'membership-read']);
  await act(async () => button(account, 'Restore Purchases').props.onClick());
  assert.deepEqual(h.calls.slice(-2), ['restore', 'membership-read']);
  h.setStoreAction(async () => ({ message: 'Use Verify store access before trying another store action.', verified: false }));
  await act(async () => button(account, 'Restore Purchases').props.onClick());
  assert.match(text(account.toJSON()), /Use Check subscription before trying another store action/);
}));

test('Pro annual selection changes the actual card period and amount, without changing other prices or access', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027PlanCards);
  await act(async () => button(v, 'Annual $60/year').props.onClick());
  const pro = v.root.findByProps({ 'data-plan': 'pro' });
  assert.match(text(pro), /\$60\/year/); assert(!text(pro).includes('$60/month'));
  assert.match(text(v.root.findByProps({ 'data-plan': 'sportsman' })), /\$4.99\/month/);
  assert.deepEqual(h.calls, []);
}));

test('trial terms are explicitly conditional on provider eligibility and actual localized authorization', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027PlanCards);
  const pro = text(v.root.findByProps({ 'data-plan': 'pro' }));
  assert.match(pro, /14 days free for eligible new subscribers, then \$7.99\/month/);
  const disclosure = text(v.toJSON());
  assert.match(disclosure, /Your store shows localized prices and determines trial eligibility/);
  assert.match(disclosure, /Subscriptions renew automatically unless canceled in your store/);
  assert.match(disclosure, /Existing subscribers keep their original renewal terms/);
  assert.deepEqual(v.root.findAllByType('a').map((a: any) => a.props.href), ['/privacy-policy', '/terms-of-service']);
  assert.deepEqual(h.calls, []);
}));

test('Sportsman restrictions, Pro/Factory telemetry and additional comparison features derive from canonical limits', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027PlanCards);
  const s = text(v.root.findByProps({ 'data-plan': 'sportsman' }));
  for (const phrase of ['One active car class', '2 active base setups', '5 active race setup slots', '48-hour', '2 timing scans', '1 Setup Assist per race weekend']) assert(s.includes(phrase), phrase);
  const pro = text(v.root.findByProps({ 'data-plan': 'pro' }));
  assert.match(pro, /Track Trace lap timing and telemetry/); assert.match(pro, /Unlimited timing scans/);
  assert.match(text(v.root.findByProps({ 'data-plan': 'factory' })), /Unlimited cars and classes/);
  const trackTrace = v.root.findAllByProps({ role: 'row' }).find((row: any) => text(row).startsWith('Track Trace recording'));
  assert.deepEqual(trackTrace.findAllByProps({ role: 'cell' }).map(text), ['FactoryIncluded', 'ProIncluded', 'SportsmanLocked']);
  const all = text(v.toJSON()); for (const feature of ['Setup export', 'Leaderboard badges', 'Advanced profile', 'Timing scans / race weekend']) assert(all.includes(feature));
  assert.match(all, /Ad-free on all plans/);
  assert(!all.includes('Timing uploads / month'));
}));

for (const plan of ['pro', 'teams']) test(`existing ${plan} keeps provider identity and displays effective 2027 access without quoting a new renewal price`, () => mounted(async (h, mount) => {
  const legacy = { user_id: uid, plan, status: 'active', subscription_source: 'revenuecat', revenuecat_store: 'app_store', revenuecat_expires_at: '2027-02-01T20:00:00Z' };
  const original = structuredClone(legacy);
  const v = await mount(h.components.Subscription2027Management, { state: { ...base, tier: plan === 'teams' ? 'team' : 'pro' }, serverNow: Date.parse(base.server_now), legacy });
  const s = text(v.toJSON());
  assert(s.includes(plan === 'teams' ? 'Factory' : 'Pro'));
  if (plan === 'teams') assert.match(s, /Original plan · Teams/);
  assert(!s.includes('free Rookie'));
  assert.equal(v.root.findByType('a').props.href, 'https://apps.apple.com/account/subscriptions'); assert(!s.includes('$7.99')); assert.doesNotMatch(s, /Monthly|Annual/); assert.deepEqual(legacy, original);
}));

test('verified expiration overrides legacy paid display and grandfather/renewal evidence is never fabricated', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027Management, { state: { ...base, tier: 'pro', valid_until: '2027-01-24T20:00:00Z', protection_status: 'candidate' }, serverNow: Date.parse(base.server_now) });
  assert.match(text(v.toJSON()), /No active plan/); assert.match(text(v.toJSON()), /awaiting verification/); assert(!text(v.toJSON()).includes('protected through'));
}));

test('verified annual trial, canceled renewal and grandfather date are displayed from server facts', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027Management, { state: { ...base, tier: 'pro', interval: 'year', trial_ends_at: '2027-02-01T20:00:00Z', will_renew: false, grandfathered: true, protection_ends_at: '2028-01-01T08:00:00Z' }, serverNow: Date.parse(base.server_now) });
  const s = text(v.toJSON()); assert.match(s, /Annual/); assert.match(s, /Trial ends/); assert.match(s, /Renewal is canceled/); assert.match(s, /protected through/); assert(!s.includes('$60'));
}));

test('continuous legacy Pro protection has no calendar end and never quotes a catalog renewal price', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027Management, {
    state: { ...base, tier: 'pro', grandfathered: true, protection_status: 'protected' },
    serverNow: Date.parse(base.server_now),
  });
  const rendered = text(v.toJSON());
  assert.match(rendered, /remains eligible and continuous/);
  assert.doesNotMatch(rendered, /2028|protected through|\$7\.99/);
}));

test('Rookie promotion only appears for verified eligibility inside the existing window; claim failure stays honest', () => mounted(async (h, mount) => {
  h.bundle.billing = { ...base, tier: 'rookie', claim_eligible: true }; h.failClaim = true;
  const v = await mount(h.components.default, { userId: uid });
  assert(button(v, 'Claim your 30 days of Sportsman'));
  await act(async () => button(v, 'Claim your 30 days of Sportsman').props.onClick());
  assert.match(text(v.toJSON()), /Claim not confirmed/); assert.match(text(v.toJSON()), /Rookie transition/); assert.equal(h.bundle.billing.tier, 'rookie');
  h.bundle.billing = { ...base, tier: 'pro', claim_eligible: true }; await act(async () => (globalThis as any).window.dispatchEvent(new Event('focus')));
  assert(!button(v, 'Claim your 30 days of Sportsman'));
  h.bundle.billing = { ...base, tier: 'rookie', claim_eligible: true, server_now: base.claim_window_end }; await act(async () => (globalThis as any).window.dispatchEvent(new Event('focus')));
  assert(!button(v, 'Claim your 30 days of Sportsman'));
}));

test('promotion double clicks make one claim and do not automatically initiate billing', () => mounted(async (h, mount) => {
  h.bundle.billing = { ...base, tier: 'rookie', claim_eligible: true };
  const v = await mount(h.components.default, { userId: uid }); const claim = button(v, 'Claim your 30 days of Sportsman');
  await act(async () => { void claim.props.onClick(); void claim.props.onClick(); });
  assert.equal(h.calls.filter(x => x === 'claim').length, 1); assert.equal(text(v.root.findByProps({ 'aria-label': 'Current membership' })), 'Current membership Sportsman'); assert(!button(v, 'Claim your 30 days of Sportsman'));
  const account = await mount(h.components.default, { userId: uid, variant: 'account' });
  assert.match(text(account.toJSON()), /30-day Sportsman promotion/);
}));

for (const [tier, targets] of [['sportsman', ['factory', 'pro']], ['pro', ['factory', 'sportsman']], ['factory', ['pro', 'sportsman']]] as const) test(`${tier}: both plan-change destinations are comparisons only, with retention and downgrade guidance`, () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027Changes, { tier });
  assert.deepEqual(v.root.findAllByType('option').slice(1).map((o: any) => o.props.value), targets);
  for (const target of targets) { await act(async () => v.root.findByType('select').props.onChange({ target: { value: target } })); assert.match(text(v.toJSON()), /Preview only/); assert.equal(v.root.findAllByType('button').length, 0); if (tier === 'factory') assert.match(text(v.toJSON()), /select one active car class/); if (target === 'sportsman') assert.match(text(v.toJSON()), /setups and telemetry are retained/); }
  assert.deepEqual(h.calls, []);
}));

test('Factory downgrade requires server-confirmed class choice before continuation and preserves historical data', () => mounted(async (h, mount) => {
  h.bundle.access.selection_required = true; h.bundle.billing.tier = 'pro';
  const history = [{ class: 'Modified', setup: 'saved', telemetry: [1, 2, 3] }], before = structuredClone(history);
  const v = await mount(h.components.default, { userId: uid, onContinue: () => h.calls.push('continued') });
  assert(button(v, 'Continue with current access').props.disabled);
  await act(async () => v.root.findByProps({ id: 'subscription-active-class' }).props.onChange({ target: { value: 'Dwarf Cars' } }));
  await act(async () => button(v, 'Confirm active class').props.onClick());
  assert(!button(v, 'Continue with current access').props.disabled);
  await act(async () => button(v, 'Continue with current access').props.onClick());
  assert.deepEqual(h.calls, ['class:Dwarf Cars', 'membership-read', 'continued']); assert.deepEqual(history, before);
}));

test('class rejection never confirms success or enables continuation', () => mounted(async (h, mount) => {
  h.bundle.access.selection_required = true; h.failClass = true;
  const v = await mount(h.components.default, { userId: uid, onContinue: () => h.calls.push('continued') });
  await act(async () => v.root.findByProps({ id: 'subscription-active-class' }).props.onChange({ target: { value: 'Modified' } }));
  await act(async () => button(v, 'Confirm active class').props.onClick());
  assert.match(text(v.toJSON()), /Class not confirmed/); assert(button(v, 'Continue with current access').props.disabled); assert(!h.calls.includes('continued'));
}));

test('late A-to-B-to-A results and sign-out cannot restore old subscription state', () => mounted(async (h, mount) => {
  let resolveOld: (value: any) => void = () => {}; let reads = 0;
  h.setRead(async id => { if (++reads === 1) return new Promise(resolve => { resolveOld = resolve; }); return { ...h.bundle, billing: { ...base, user_id: id, tier: 'sportsman' } }; });
  const v = await mount(h.components.default, { userId: uid });
  await act(async () => { h.switchUser(other); v.update(React.createElement(h.components.default, { userId: other })); });
  await act(async () => { h.switchUser(uid); v.update(React.createElement(h.components.default, { userId: uid })); });
  await act(async () => resolveOld({ ...h.bundle, billing: { ...base, tier: 'factory' } }));
  const membership = v.root.findByProps({ 'aria-label': 'Current membership' }); assert.match(text(membership), /Sportsman$/);
  await act(async () => h.switchUser('')); assert.equal(v.root.findAllByProps({ 'aria-label': 'Current membership' }).length, 0);
}));

test('native restoration is visibly held and web cannot initiate a native purchase or external checkout', () => mounted(async (h, mount) => {
  h.native = true; h.bundle.billing = { ...base, provider: 'stripe' };
  const v = await mount(h.components.default, { userId: uid, variant: 'account' });
  assert(button(v, 'Restore Purchases').props.disabled); assert.match(text(v.toJSON()), /Manage your web subscription in browser Account Settings/);
  h.native = false; await act(async () => v.update(React.createElement(h.components.default, { userId: uid, variant: 'account' })));
  assert(!button(v, 'Restore Purchases')); assert(!v.root.findAllByType('a').some((n: any) => /stripe|checkout/i.test(n.props.href))); assert.deepEqual(h.calls, []);
}));

test('2027 PlanSelection replaces the legacy selector instead of appending duplicate acquisition choices', () => mounted(async (h, mount) => {
  const v = await mount(h.load('components/PlanSelection.tsx').default, { userId: uid, onComplete: () => {} });
  assert.equal(v.root.findAllByType('article').length, 3); assert(!text(v.toJSON()).includes('Continue Free')); assert(button(v, 'Continue with current access'));
}));

test('upgrade current-access navigation opens landing without selecting Rookie or invoking legacy billing', () => mounted(async (h, mount) => {
  const v = await mount(h.load('pages/Upgrade.tsx').default);
  await act(async () => button(v, 'Continue with current access').props.onClick()); assert.deepEqual(h.calls, ['navigate:/app']);
}));

test('native pricing renders the 2027 selector when offering selection is active', () => mounted(async (h, mount) => {
  h.native = true;
  h.offeringSelection = true;
  const v = await mount(h.load('pages/Upgrade.tsx').default);
  assert.deepEqual(v.root.findAllByType('article').map((node: any) => node.props['data-plan']), ['factory', 'pro', 'sportsman']);
  assert(button(v, 'Continue with current access'));
  assert(!button(v, 'Open store subscriptions'));
}));

test('actual 2027 Account Settings shows canonical management instead of the free Rookie fallback', () => mounted(async (h, mount) => {
  h.bundle.billing = { ...base, tier: 'team', provider: 'revenuecat', store: 'play_store' };
  const v = await mount(h.load('components/SettingsModal.tsx').default, { isOpen: true, onClose() {}, user: h.user() });
  assert.match(text(v.toJSON()), /Factory/); assert.match(text(v.toJSON()), /Google Play/); assert(!text(v.toJSON()).includes('free Rookie plan')); assert.equal(v.root.findAllByProps({ 'aria-label': '2027 subscription management' }).length, 1);
}));

test('onboarding preserves discipline then class then subscription before current-access completion', () => mounted(async (h, mount) => {
  const v = await mount(h.load('components/OnboardingFlow.tsx').default, { userId: uid, onProgress: (step: string) => h.calls.push(step), onComplete: (car: string) => h.calls.push('landing:' + car) });
  const discipline = v.root.findAllByType('button').find((n: any) => /^Dirt Track Oval -/.test(n.props['aria-label'] || ''));
  assert(discipline); await act(async () => discipline.props.onClick());
  const car = v.root.findAllByType('button').find((n: any) => /^Dwarf Cars -/.test(n.props['aria-label'] || ''));
  assert(car); await act(async () => car.props.onClick());
  assert.equal(v.root.findAllByType('article').length, 3);
  await act(async () => button(v, 'Continue with current access').props.onClick());
  assert.deepEqual(h.calls, ['vehicle', 'plan', 'landing:Dwarf Cars']);
}));

test('2027 client reads bind status, legacy identity and class access to the same verified account', async () => {
  let identity = uid, swap = false;
  const rpcNames: string[] = [];
  const supabase = { auth: { getUser: async () => ({ data: { user: { id: identity } } }) }, rpc: async (name: string) => { rpcNames.push(name); if (swap) identity = other; return { data: name === 'get_onlyfast_2027_billing_status' ? base : { tier: 'sportsman', selection_required: false, active_class: null } }; } };
  const source = readFileSync(new URL('../src/lib/subscription2027Billing.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.ONLYFAST_2027_PREVIEW', 'true').replaceAll('import.meta.env.ONLYFAST_2027_RELEASE', 'false');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} as Record<string, (id: string) => Promise<any>> };
  new Function('require', 'module', 'exports', output)((name: string) => name === './supabase' ? { supabase, supabaseUrl: 'https://mfzajhnfonrfuiwxgvhe.supabase.co' } : name === './subscription' ? { fetchUserSubscription: async () => null } : require('../src/lib/billing2027State.ts'), mod, mod.exports);
  const account = await mod.exports.readSubscription2027Account(uid); assert.equal(account.access.active_class, ''); assert.equal(account.billing.user_id, uid); assert(rpcNames.includes('get_onlyfast_2027_account_access'));
  swap = true; await assert.rejects(() => mod.exports.readSubscription2027Account(uid), /account changed/);
});

test('selection reaches the chosen monthly package and store errors are shown next to the controls', () => mounted(async (h, mount) => {
  h.native = true;
  h.nativeQa = true;
  h.setStoreAction(async (_id, action, identifier) => {
    h.calls.push(`${action}:${identifier}`);
    throw Error('The store could not open this plan.');
  });
  const v = await mount(h.components.default, { userId: uid });
  for (const [plan, identifier] of [['factory', '$rc_custom_factory_monthly'], ['sportsman', '$rc_custom_sportsman_monthly'], ['pro', '$rc_monthly']]) {
    await act(async () => v.root.findByProps({ 'data-plan': plan }).props.onClick());
    assert.equal(v.root.findByProps({ 'data-plan': plan }).props['data-selected'], true);
    assert.equal(v.root.findAllByType('article').filter((card: any) => card.props['data-selected']).length, 1);
    await act(async () => button(v, plan === 'pro' ? 'Continue with Pro' : 'Continue').props.onClick());
    assert.equal(h.calls.at(-1), `purchase:${identifier}`);
    assert.match(text(v.root.findByProps({ role: 'alert' })), /store could not open/);
  }
}));

test('an existing subscriber can compare plans, open the original store, and leave with current access', () => mounted(async (h, mount) => {
  h.native = true;
  h.nativeQa = true;
  h.bundle = { ...h.bundle, billing: { ...base, provider: 'revenuecat', store: 'app_store', status: 'active', expires_at: '2027-02-10T20:00:00Z', tier: 'pro', interval: 'month' } };
  const v = await mount(h.components.default, { userId: uid, onContinue: () => { h.calls.push('continue'); } });
  assert.equal(button(v, 'Continue'), undefined);
  await act(async () => button(v, 'Select Factory').props.onClick());
  assert.equal(v.root.findByProps({ 'data-plan': 'factory' }).props['data-selected'], true);
  assert.equal(v.root.findByProps({ 'data-plan-action': true }).props.href, 'https://apps.apple.com/account/subscriptions');
  await act(async () => button(v, 'Continue with current access').props.onClick());
  assert.deepEqual(h.calls, ['continue']);
}));

for (const [action, endpoint] of [
  ['claimSportsman2027', 'claim-2027-sportsman-trial'],
  ['reconcileNative2027', 'billing-2027-sync'],
]) {
  test(`${action} sends only the initiating JWT and discards a response after an account switch`, async () => {
    let identity = uid;
    let sessionOwner = other;
    let sent: unknown;
    const supabase = {
      auth: {
        getUser: async () => ({ data: { user: { id: identity } } }),
        getSession: async () => ({ data: { session: { user: { id: sessionOwner }, access_token: 'fixture-token-A' } } }),
      },
      functions: {
        invoke: async (name: string, options: unknown) => {
          sent = { name, options };
          identity = other;
          return { data: { subscription: base } };
        },
      },
    };
    const source = readFileSync(new URL('../src/lib/subscription2027Billing.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.ONLYFAST_2027_PREVIEW', 'true').replaceAll('import.meta.env.ONLYFAST_2027_RELEASE', 'false');
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} as Record<string, (id: string) => Promise<unknown>> };
    new Function('require', 'module', 'exports', output)((name: string) => name === './supabase' ? { supabase, supabaseUrl: 'https://mfzajhnfonrfuiwxgvhe.supabase.co' } : name === './subscription' ? {} : require('../src/lib/billing2027State.ts'), mod, mod.exports);
    await assert.rejects(() => mod.exports[action](uid), /account changed/);
    assert.equal(sent, undefined);
    sessionOwner = uid;
    await assert.rejects(() => mod.exports[action](uid), /account changed/);
    assert.deepEqual(sent, { name: endpoint, options: { body: {}, headers: { Authorization: 'Bearer fixture-token-A' } } });
  });
}

test('canonical provider state never borrows a stale historical store or expiration from another source', () => mounted(async (h, mount) => {
  const legacy = { user_id: uid, plan: 'teams', subscription_source: 'revenuecat', revenuecat_store: 'app_store', revenuecat_expires_at: '2020-01-01T00:00:00Z' };
  const v = await mount(h.components.Subscription2027Management, { state: { ...base, tier: 'pro', provider: 'stripe', store: 'stripe' }, serverNow: Date.parse(base.server_now), legacy });
  const s = text(v.toJSON());
  assert.match(s, /Manage your web subscription in browser Account Settings/);
  assert.doesNotMatch(s, /2020|Access ended|Access through|App Store/);
  assert.equal(v.root.findAllByType('a').length, 0);
}));

test('signed-out pricing renders exactly three plans without dereferencing a missing account or reading account data', () => mounted(async (h, mount) => {
  h.switchUser(''); h.setRead(async () => { throw Error('Signed-out pricing must not request account data'); });
  const v = await mount(h.load('pages/Upgrade.tsx').default);
  assert.match(text(v.toJSON()), /Sign in or create an account/); assert.equal(v.root.findAllByType('article').length, 3);
  assert.equal(v.root.findAllByProps({ 'aria-label': '2027 subscription management' }).length, 0); assert(!button(v, 'Continue with current access'));
}));

test('new accounts see the Pro offer without an existing membership label', () => mounted(async (h, mount) => {
  const v = await mount(h.components.Subscription2027PlanCards, { currentTier: 'unsubscribed' });
  assert.doesNotMatch(text(v.toJSON()), /read-only|Current membership/i);
  assert.match(text(v.toJSON()), /14 days free/);
}));

function paidSignup(h: ReturnType<typeof harness>, store = 'app_store') {
  h.bundle = { ...h.bundle, billing: { ...base, tier:'pro', provider:'revenuecat', store,
    status:'trialing', expires_at:'2027-02-08T20:00:00Z', trial_ends_at:'2027-02-08T20:00:00Z' },
    access:{ ...h.bundle.access, tier:'pro', active_class:null } };
}
function newSignup(h: ReturnType<typeof harness>) {
  h.native = true; h.nativeQa = true;
  h.bundle = { ...h.bundle, billing:{ ...base, tier:'unsubscribed' },
    access:{ ...h.bundle.access, tier:'unsubscribed', active_class:null } };
}
const resumeProps = {userId:uid,initialStep:'plan',initialDiscipline:'dirt_oval',initialClass:'Dwarf Cars'};
for (const store of ['app_store','play_store']) {
  test(store+' trial opens dashboard once without a second tap', () => mounted(async (h,mount)=>{
    newSignup(h);
    h.setStoreAction(async (_id,action,identifier)=>{
      h.calls.push(action+':'+identifier); paidSignup(h,store); return {verified:true,message:'verified'};
    });
    const v=await mount(h.load('components/OnboardingFlow.tsx').default, {...resumeProps,onComplete:(car:string)=>h.calls.push('landing:'+car)});
    await act(async()=>button(v,'Annual $60/year').props.onClick());
    await act(async()=>button(v,'Continue with Pro').props.onClick());
    await act(async()=>window.dispatchEvent(new Event('focus')));
    assert.deepEqual(h.calls,['purchase:$rc_annual','membership-read','landing:Dwarf Cars']);
  }));
}
test('reopening signup completes an existing trial with no store call',()=>mounted(async(h,mount)=>{
  paidSignup(h);
  await mount(h.load('components/OnboardingFlow.tsx').default,{...resumeProps,onComplete:(car:string)=>h.calls.push(car)});
  assert.deepEqual(h.calls,['Dwarf Cars']);
}));
test('pending signup checks status again and never purchases twice',()=>mounted(async(h,mount)=>{
  newSignup(h);
  h.setStoreAction(async (_id,action)=>{
    h.calls.push(action);
    if(action==='purchase')return {verified:false,pending:true,message:'Waiting'};
    paidSignup(h);return {verified:true,message:'verified'};
  });
  const v=await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>h.calls.push('done')});
  await act(async()=>button(v,'Select Pro').props.onClick());
  await act(async()=>button(v,'Continue with Pro').props.onClick());
  assert.match(text(v.toJSON()),/check again automatically/);
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1700));});
  assert.deepEqual(h.calls,['purchase','refresh','membership-read','done']);
}));
test('cancel leaves signup open, with no automatic continuation',()=>mounted(async(h,mount)=>{
  newSignup(h);
  h.setStoreAction(async (_id,action)=>{h.calls.push(action);return {verified:false,message:'Canceled'};});
  const v=await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>h.calls.push('done')});
  await act(async()=>button(v,'Select Pro').props.onClick());
  await act(async()=>button(v,'Continue with Pro').props.onClick());
  assert.deepEqual(h.calls,['purchase']);assert.match(text(v.toJSON()),/Canceled/);
}));
test('required class choice blocks automatic completion',()=>mounted(async(h,mount)=>{
  paidSignup(h);h.bundle.access.selection_required=true;
  await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>h.calls.push('done')});
  assert.deepEqual(h.calls,[]);
}));
test('signup failure allows manual retry without repeat purchase',()=>mounted(async(h,mount)=>{
  paidSignup(h);
  const v=await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>{h.calls.push('done'); if(h.calls.length===1)throw Error('Save failed');}});
  assert.deepEqual(h.calls,['done']);
  await act(async()=>button(v,'Continue with current access').props.onClick());
  assert.deepEqual(h.calls,['done','done']);
}));

test('signup rechecks current access before completing and rejects a revoked trial',()=>mounted(async(h,mount)=>{
  paidSignup(h);
  const snapshot=structuredClone(h.bundle);
  newSignup(h);
  let calls=0;
  h.setRead(async()=>++calls===1?snapshot:h.bundle);
  await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>h.calls.push('done')});
  assert.equal(calls,2);
  assert.deepEqual(h.calls,[]);
}));
test('sign-out during final membership check cancels navigation',()=>mounted(async(h,mount)=>{
  paidSignup(h);
  let reads=0;
  h.setRead(async()=>{if(++reads===2)h.switchUser('');return h.bundle;});
  await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>h.calls.push('done')});
  assert.equal(reads,2);
  assert.deepEqual(h.calls,[]);
}));

for (const variant of ['plans','account']) {
  test('Tulsa redemption uses only the proper native store on '+variant, () => mounted(async (h, mount) => {
    h.native = true; h.nativeQa = true; h.platform = 'android';
    h.bundle.billing = {...base, tier:'unsubscribed'};
    h.bundle.access.tier = 'unsubscribed';
    h.setStoreAction(async (_id, action, identifier) => {
      h.calls.push(action+':'+identifier);
      return {message:'Pending', verified:false};
    });
    const v = await mount(h.components.default, {userId:uid, variant});
    assert.match(text(v.toJSON()),/Redeem code/);
    assert.doesNotMatch(text(v.toJSON()),/in the App Store/);
    if (variant === 'plans') {
      await act(async()=>v.root.findByProps({'data-plan':'pro'}).props.onClick());
      const card = v.root.findByProps({'aria-label':'Google Play promo code'});
      assert.match(text(card),/TULSA2027.*Redeem code/);
      assert(button(v,'Copy code'));
      assert(button(v,'Continue with Pro'));
      assert.deepEqual(h.calls,[]);
      await act(async()=>v.root.findAllByType('button').find((b:any)=>text(b).startsWith('Annual ')).props.onClick());
      assert.equal(v.root.findAllByProps({'aria-label':'Google Play promo code'}).length,0);
    }
    await act(async()=>button(v, 'Open Pro Monthly in Google Play').props.onClick());
    assert.deepEqual(h.calls,['purchase:$rc_monthly']);
    h.platform = 'ios';
    await act(async()=>v.update(React.createElement(h.components.default, {userId:uid, variant})));
    assert.equal(v.root.findAllByType('a').filter((a:any)=>a.props.href === 'https://apps.apple.com/redeem?ctx=offercodes&id=6792149373&code=TULSA2027').length,1);
    assert.doesNotMatch(text(v.toJSON()),/Open Pro Monthly in Google Play/);
    h.bundle.billing.server_now='2027-02-01T08:00:00Z';
    await act(async()=> (globalThis as any).window.dispatchEvent(new Event('focus')));
    assert.doesNotMatch(text(v.toJSON()),/TULSA2027/);
  }));
}

for (const platform of ['android','ios']) {
  for (const scenario of ['slow','hung','held','failed','ready','web','hidden']) {
    test(platform+' checkout availability '+scenario, t => mounted(async (h,mount) => {
      t.mock.timers.enable({apis:['setTimeout']});
      newSignup(h);
      h.nativeQa=false;
      h.platform=platform;
      h.native=scenario!=='web';
      h.offeringSelection=scenario!=='held';
      const faults:unknown[]=[];
      h.supabase.rpc=async (name,body)=>{faults.push([name,body]);};
      const pending=Promise.withResolvers<any>();
      if (scenario==='slow'||scenario==='hung'||scenario==='hidden') h.setRead(()=>pending.promise);
      if (scenario==='failed') h.setRead(async()=>{throw Error('Lookup failed');});
      const v=await mount(h.components.default,{userId:uid,onboarding:true,onContinue:()=>{}});
      const loading=()=>button(v,'Loading subscription options…');
      const advance=async (ms:number)=>act(async()=>{t.mock.timers.tick(ms);t.mock.timers.tick(1);});
      if (scenario==='web'||scenario==='failed') {
        assert(button(v,'Purchases unavailable').props.disabled);
        await advance(12000);
        assert.deepEqual(faults,scenario==='web'?[]:[['of_checkout_fault',{category:'plans_error',device:platform}]]);
        return;
      }
      if (scenario!=='ready') assert(loading().props.disabled);
      if (scenario==='hidden') {
        Object.defineProperty(document,'hidden',{value:true});
        document.dispatchEvent(new Event('visibilitychange'));
        await advance(12000);
        assert(loading()); assert.deepEqual(faults,[]);
        return;
      }
      await advance(9000);
      assert.deepEqual(faults,[]);
      if (scenario==='slow') await act(async()=>{pending.resolve(h.bundle);});
      await advance(2000);
      if (scenario==='held'||scenario==='hung') {
        assert(button(v,'Purchases unavailable').props.disabled);
        await advance(20000);
        assert.deepEqual(faults,[['of_checkout_fault',{category:'unavailable_error',device:platform}]]);
        if (scenario==='hung') {
          assert(button(v,'Refresh subscription status'));
          await act(async()=>{pending.resolve(h.bundle);});
          assert(button(v,'Select Pro'));
        }
        return;
      }
      assert.deepEqual(faults,[]);
      assert(button(v,'Continue').props.disabled);
      await act(async()=>button(v,'Select Pro').props.onClick());
      assert(!button(v,'Continue with Pro').props.disabled);
    },true));
  }
}

for(const scenario of ['promo','standard','returning','portal','native','disabled','cancel','verify']){
 test('browser checkout '+scenario,()=>mounted(async(h,mount)=>{
    newSignup(h);
    h.native=scenario==='native';h.nativeQa=false;h.offeringSelection=true;
    const redirects:string[]=[], requests:any[]=[];
    const href='https://onlyfast.app/upgrade'+(['verify','cancel'].includes(scenario)?'?web_checkout='+scenario:'');
    Object.assign(window,{location:{href,origin:'https://onlyfast.app',assign:(u:string)=>redirects.push(u),replace:(u:string)=>redirects.push(u)},history:{replaceState(){}}});
    if(scenario==='portal')h.bundle.billing={...base,provider:'stripe',store:'stripe',tier:'pro',status:'active',expires_at:'2027-04-01T00:00:00Z'};
    h.supabase.functions.invoke=async(name,{body})=>{
      requests.push(body);assert.equal(name,'web-checkout-2027');
      const eligible=scenario!=='returning';
      return {data:body.op==='options'?{enabled:scenario!=='disabled',eligible,promo:eligible}:
        body.op==='verify'?{state:'trialing'}:body.op==='cancel'?{state:'none'}:
        {url:body.op==='portal'?'https://billing.stripe.com/test':'https://checkout.stripe.com/test'}};
    };
    const v=await mount(h.components.default,{userId:uid,onContinue:()=>{}});
    if(scenario==='native'){assert.equal(requests.length,0);return;}
    if(scenario==='verify'){assert.deepEqual(redirects,['/app']);return;}
    if(scenario==='disabled'){assert(!button(v,'Select Pro'));return;}
    if(scenario==='portal'){
      await act(async()=>button(v,'Manage or cancel subscription').props.onClick());
      assert.deepEqual(redirects,['https://billing.stripe.com/test']);return;
    }
    if(scenario==='cancel')assert.equal(requests[0].op,'cancel');
    await act(async()=>button(v,'Select Pro').props.onClick());
    if(scenario==='promo'){
      await act(async()=>v.root.findByType('input').props.onChange({target:{value:' tulsa2027 '}}));
      assert.match(text(v.toJSON()),/30 days free/);
    }
    await act(async()=>{button(v,'Continue with Pro').props.onClick();button(v,'Continue with Pro').props.onClick();});
    assert.deepEqual(redirects,['https://checkout.stripe.com/test']);
    assert.deepEqual(requests.at(-1),{op:'start',user:uid,plan:'$rc_monthly',code:scenario==='promo'?'TULSA2027':'',days:scenario==='promo'?30:scenario==='returning'?0:14});
 },true,true));
}
