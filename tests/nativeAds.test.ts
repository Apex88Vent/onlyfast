import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as trusted from '../src/lib/trustedMembership.ts';
import type { Billing2027Status } from '../src/lib/billing2027State.ts';
import * as environment from '../src/lib/nativeEnvironment.ts';
import * as bannerSafety from '../src/lib/nativeBannerSafety.ts';
import * as adsMode from '../src/lib/nativeAdsMode.ts';
import { confirmPendingSave, setupSyncError } from '../src/lib/offlineQueue.ts';

// Execute real application modules with isolated browser/network boundaries.
function loadModule<T>(path: string, dependencies: Record<string, unknown>, env = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    .replaceAll('import.meta.env', 'testEnvironment');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, unknown> = {};
  new Function('require', 'exports', 'testEnvironment', js)((name: string) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports, env);
  return exports as T;
}
const membership = loadModule<typeof import('../src/lib/membership.ts')>('../src/lib/membership.ts', {
  '@/lib/supabase': { supabase: {} }, './trustedMembership': trusted,
  '@/lib/testAccount': { isCurrentUserTestAccount: () => false },
});
const ads = loadModule<typeof import('../src/lib/ads.ts')>('../src/lib/ads.ts', { '@/lib/membership': membership, '@/lib/trustedMembership': trusted });
const native = loadModule<typeof import('../src/lib/nativeAds.ts')>('../src/lib/nativeAds.ts', {
  './ads': ads, './nativeEnvironment': environment, './trustedMembership': trusted,
  './supabase': { supabase: {} },
  './nativeBannerSafety': bannerSafety,
  './nativeAdsMode': adsMode,
}, { VITE_MEDIAN_ADMOB_ENABLED: 'true' });

const paid = (plan: string) => ({ plan, status: 'active', subscription_source: 'stripe' });
test('advertising requires resolved, current-user evidence; editable metadata cannot establish eligibility', async () => {
  trusted.clearTrustedMembership();
  assert.equal(ads.shouldShowAds(null), false);
  assert.equal(ads.shouldShowAds({ id: 'a', user_metadata: { membership_tier: 'rookie' } }), false);
  trusted.setTrustedAuthorization('a', null, {});
  assert.equal(ads.shouldShowAds({ id: 'a' }), true);
  assert.equal(ads.shouldShowAds({ id: 'b' }), false);
  trusted.clearTrustedMembership('b');
  assert.equal(ads.shouldShowAds({ id: 'b' }), false);
  assert.equal(ads.shouldShowAds({ id: 'a' }), false);
});
for (const [label, row, grants] of [
  ['Pro', paid('pro'), {}], ['Teams', paid('teams'), {}],
  ['Admin', null, { has_admin_full_access: true }],
  ['ambassador', null, { promo_access_level: 'ambassador' }],
  ['promotional', null, { promo_access_level: 'pro' }],
  ['ad-free', null, { promo_access_level: 'ad_free' }],
] as const) test(`${label} authorized accounts never see ads`, async () => {
  trusted.setTrustedAuthorization('a', row, grants);
  assert.equal(ads.shouldShowAds({ id: 'a', user_metadata: { membership_tier: 'rookie' } }), false);
});
test('ad-only invalidation and freshness expiry preserve existing subscription entitlements', async () => {
  trusted.setTrustedAuthorization('a', paid('pro'), {});
  trusted.invalidateAdvertisingMembership('a');
  assert.equal(ads.shouldShowAds({ id: 'a' }), false);
  assert.equal(trusted.getTrustedMembership()?.membership_tier, 'pro');
  trusted.setTrustedAuthorization('a', null, {});
  const expires = trusted.getAdvertisingAuthorizationExpiry()!;
  assert.ok(trusted.getTrustedAdvertisingMembership('a', expires - 1));
  assert.equal(trusted.getTrustedAdvertisingMembership('a', expires), null);
  assert.equal(trusted.getTrustedAdvertisingMembership('a', expires - trusted.AD_AUTHORIZATION_MAX_AGE_MS - 1), null);
  trusted.invalidateAdvertisingMembership('a');
  assert.equal(ads.shouldShowAds({ id: 'a' }), false);
  assert.equal(trusted.getTrustedMembership()?.membership_tier, 'rookie');
});
test('unknown subscription plans are ambiguous for advertising without changing entitlement resolution', async () => {
  trusted.setTrustedAuthorization('a', paid('unknown'), {});
  assert.equal(ads.shouldShowAds({ id: 'a' }), false);
  assert.equal(trusted.getTrustedMembership()?.membership_tier, 'rookie');
});

test('2027 billing keeps Sportsman, Pro, Factory, and read-only accounts ad-free', () => {
  const now = new Date();
  const expires = new Date(now.getTime() + 60_000).toISOString();
  const billing: Billing2027Status = {
    version: 1, user_id: 'a', server_now: now.toISOString(), tier: 'rookie', valid_until: null,
    provider: null, store: null, interval: null, status: null, expires_at: null, trial_ends_at: null,
    will_renew: null, promo_claimed_at: null, promo_expires_at: null,
    claim_window_start: expires, claim_window_end: expires, claim_eligible: false,
    grandfathered: false, protection_status: null, protection_ends_at: null,
  };
  for (const tier of ['sportsman', 'pro', 'factory', 'unsubscribed'] as const) {
    trusted.setTrustedAuthorization('a', null, {}, null, tier, { ...billing, tier });
    assert.equal(ads.shouldShowAds({ id: 'a' }), false, tier);
    assert.equal(trusted.getTrustedAdvertisingMembership('a', Date.now(), false), null, tier);
  }
  trusted.setTrustedAuthorization('a', null, {}, 'rookie', 'rookie', {
    ...billing, provider: 'revenuecat', status: 'active', expires_at: expires,
  });
  assert.equal(ads.shouldShowAds({ id: 'a' }), false, 'a verified receipt survives a Rookie test override');
  trusted.setTrustedAuthorization('a', null, {}, null, 'rookie', billing);
  assert.equal(ads.shouldShowAds({ id: 'a' }), true, 'verified Rookie retains its existing ad eligibility');
});

async function fixture(storage = new Map<string, string>(), useTrustedMembership = false,
  initial: Partial<{ enabled: boolean; completeConsent: boolean; eligible: boolean; touch: number; ua: string; rollout: boolean; device: boolean;
    permission: import('../src/lib/nativeAds.ts').NativeAdPermission; region: 'US' | 'excluded' | 'unknown'; houseOnly: boolean }> = {}) {
  const calls: string[] = [];
  const state = { enabled: true, completeConsent: true, eligible: true, rollout: false, device: true, bannerSafe: true, touch: 0,
    ua: 'MedianAndroid/1.0 Android', now: 1_000_000, permission: 'allowed' as const, region: 'US' as const, houseOnly: false, houseSafe: true, ...initial };
  const bridge = {
    banner: { enable: () => { calls.push('enable'); }, disable: () => { calls.push('disable'); } },
    showInterstitialIfReady: () => { calls.push('interstitial'); },
    request: (state.completeConsent && state.enabled ? { consent: async () => ({ result: true }),
      tracking: async () => ({ status: 'denied' }) } : undefined) as
      { consent: () => Promise<unknown>; tracking?: () => Promise<unknown> } | undefined,
  };
  const host = { bridge: bridge as typeof bridge | undefined };
  const controller = new native.NativeAdsController({
    houseOnly: state.houseOnly,
    houseInterstitialSafe: () => state.houseSafe,
    nativeAdPermission: () => state.permission,
    adRegion: () => state.region,
    enabled: id => state.enabled && (!state.rollout || native.nativeAdsRolloutEnabled('true', id)),
    deviceAllowed: () => state.device,
    bannerSafe: () => state.bannerSafe,
    eligible: (id: string) => state.eligible && (!useTrustedMembership || ads.shouldShowAds({ id })), userAgent: () => state.ua,
    bridge: () => host.bridge, now: () => state.now,
    maxTouchPoints: () => state.touch,
    storage: () => ({ getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); } }),
  });
  controller.setUser('a'); controller.setForeground(true); controller.setRouteSupported(true);
  controller.setPlacement('a', 'home');
  if (controller.getConsentStatus().status === 'pending') await controller.requestConsent();
  return { controller, calls, state, host, bridge, storage };
}
const complete = (f: Awaited<ReturnType<typeof fixture>>, overrides = {}) => f.controller.completeManualSave(
  f.controller.beginManualSave('a'), { persisted: true, queued: false, editing: false, ...overrides });

test('a verified wrapper sequences native consent before Rookie banners and post-save interstitials on both platforms', async () => {
  for (const ua of ['MedianAndroid/1.0 Android', 'MedianIOS/1.0 iPhone', 'GoNativeIOS/1.0', 'Mozilla/5.0 Macintosh Median/1.0']) {
    trusted.setTrustedAuthorization('a', null, {});
    const f = await fixture(new Map(), true, { ua, touch: 5 });
    assert.ok(f.calls.includes('enable'), ua);
    assert.equal(complete(f), 'requested', ua);
    assert.equal(complete(f), 'suppressed', '600-second cooldown still applies');
    f.controller.setPlacement('a', 'scan');
    assert.equal(f.calls.at(-1), 'disable');
    trusted.clearTrustedMembership();
  }
});

test('native consent never overrides verified paid, admin, promotional or logged-out ad restrictions on either platform', async () => {
  for (const ua of ['MedianAndroid/1.0 Android', 'MedianIOS/1.0']) {
    for (const [row, grants] of [[paid('pro'), {}], [paid('teams'), {}], [null, { has_admin_full_access: true }],
      [null, { promo_access_level: 'ambassador' }], [null, { promo_access_level: 'ad_free' }], [null, { promo_access_level: 'pro' }]] as const) {
      trusted.setTrustedAuthorization('a', row, grants);
      const f = await fixture(new Map(), true, { ua });
      assert.ok(!f.calls.includes('enable'));
      assert.equal(complete(f), 'suppressed');
      f.controller.setUser(null); f.controller.refresh();
      assert.ok(!f.calls.includes('interstitial'));
      trusted.clearTrustedMembership();
    }
  }
});

test('iOS ATT precedes UMP; tracking denial does not fabricate an ad permission decision', async () => {
  for (const status of ['authorized', 'denied', 'restricted']) {
    const f = await fixture(new Map(), false, { ua: 'MedianIOS/1.0', completeConsent: false });
    const events: string[] = [];
    f.bridge.request = {
      tracking: async () => { events.push('tracking'); return { status }; },
      consent: async () => { events.push('consent'); return { result: false }; },
    };
    assert.equal(await f.controller.requestConsent(), 'unverified');
    assert.deepEqual(events, ['tracking', 'consent']);
    assert.deepEqual(f.controller.getConsentStatus().trackingResponse, { status });
    assert.equal(complete(f), 'requested');
  }
});


test('iOS cannot skip ATT or call UMP after leaving the foreground', async () => {
  const missing = await fixture(new Map(), false, { ua: 'MedianIOS/1.0', completeConsent: false });
  missing.bridge.request = { consent: async () => { assert.fail('ATT bridge unavailable'); } };
  assert.equal(await missing.controller.requestConsent(), 'unavailable');
  assert.equal(complete(missing), 'suppressed');
  const f = await fixture(new Map(), false, { ua: 'MedianIOS/1.0', completeConsent: false });
  let finish!: (value: unknown) => void;
  f.bridge.request = {
    tracking: () => new Promise(resolve => { finish = resolve; }),
    consent: async () => { assert.fail('background app must not open UMP'); },
  };
  const pending = f.controller.requestConsent();
  f.controller.setForeground(false);
  finish({ status: 'denied' });
  assert.equal(await pending, 'error');
  f.controller.setForeground(true);
  assert.equal(complete(f), 'suppressed');
});

test('a replacement native bridge must complete its own consent flow before ad commands', async () => {
  const f = await fixture();
  let finish!: (value: unknown) => void;
  f.calls.length = 0;
  f.host.bridge = { ...f.bridge, request: { consent: () => new Promise(resolve => { finish = resolve; }) } };
  f.controller.refresh();
  assert.equal(complete(f), 'suppressed');
  assert.ok(!f.calls.includes('enable'));
  finish({ result: true });
  await f.controller.requestConsent();
  assert.ok(f.calls.includes('enable'));
});

test('iOS banners follow safe dashboard views and retain modal and keyboard exclusions', async () => {
  const f = await fixture(new Map(), false, { ua: 'MedianIOS/1.0' });
  for (const view of ['home', 'schedule', 'saved', 'setup', 'create-base', 'todo', 'parts', 'compare']) {
    f.controller.setPlacement('a', view); assert.equal(f.calls.at(-1), 'enable');
    const resume = f.controller.suspend(); assert.equal(f.calls.at(-1), 'disable'); resume();
  }
  f.state.bannerSafe = false; f.controller.refresh(); assert.equal(f.calls.at(-1), 'disable');
  f.state.bannerSafe = true;
  for (const view of ['scan', 'onboarding', 'account', 'pricing']) {
    f.controller.setPlacement('a', view); assert.equal(f.calls.at(-1), 'disable');
  }
  f.controller.setForeground(false); assert.equal(complete(f), 'suppressed');
});

test('one shared banner follows safe dashboard views without duplicating enables; unsupported screens and stale cleanup hide it', async () => {
  const f = await fixture();
  assert.equal(f.calls.filter(c => c === 'enable').length, 1);
  f.controller.refresh(); assert.equal(f.calls.filter(c => c === 'enable').length, 1);
  for (const view of ['schedule', 'saved', 'setup', 'create-base', 'todo', 'parts', 'compare']) f.controller.setPlacement('a', view);
  assert.equal(f.calls.filter(c => c === 'enable').length, 1);
  for (const view of ['scan', 'onboarding', 'account', 'pricing']) {
    f.controller.setPlacement('a', 'home'); f.controller.setPlacement('a', view);
    assert.equal(f.calls.at(-1), 'disable');
  }
  const releaseOld = f.controller.setPlacement('a', 'schedule');
  const releaseNew = f.controller.setPlacement('a', 'saved');
  releaseOld(); assert.equal(f.calls.at(-1), 'enable');
  releaseNew(); assert.equal(f.calls.at(-1), 'disable');
});
test('eligibility loss, account switches, logout, background and account routes immediately hide banners', async () => {
  const f = await fixture();
  f.state.eligible = false; f.controller.refresh(); assert.equal(f.calls.at(-1), 'disable');
  f.state.eligible = true; f.controller.refresh(); assert.equal(f.calls.at(-1), 'enable');
  f.controller.setUser('b'); assert.equal(f.calls.at(-1), 'disable');
  f.controller.setPlacement('b', 'home'); await f.controller.requestConsent(); assert.equal(f.calls.at(-1), 'enable');
  f.controller.setForeground(false); assert.equal(f.calls.at(-1), 'disable');
  f.controller.setForeground(true); assert.equal(f.calls.at(-1), 'enable');
  f.controller.setRouteSupported(false); assert.equal(f.calls.at(-1), 'disable');
  f.controller.setRouteSupported(true);
  const release = f.controller.suspend(); assert.equal(f.calls.at(-1), 'disable');
  release(); assert.equal(f.calls.at(-1), 'enable');
  f.controller.setUser(null); assert.equal(f.calls.at(-1), 'disable');
});

test('banner-only safety hides the bottom banner without cancelling working save/Assist opportunities or their shared cooldown', async () => {
  const f = await fixture(); f.controller.setPlacement('a', 'setup');
  const ticket = f.controller.beginManualSave('a');
  f.state.bannerSafe = false; f.controller.refresh();
  assert.equal(f.calls.at(-1), 'disable');
  assert.ok(f.controller.getDiagnostics().bannerBlockers.includes('banner-space-or-input-unsafe'));
  assert.equal(f.controller.completeManualSave(ticket, { persisted: true, queued: false, editing: false }), 'requested');
  f.state.bannerSafe = true; f.controller.refresh(); assert.equal(f.calls.at(-1), 'enable');
  assert.equal(f.controller.completeSetupAssistDismissal(f.controller.beginSetupAssistDismissal('a')), 'suppressed');
  assert.equal(f.controller.getDiagnostics().lastInterstitialSuppression, 'cooldown');
  assert.equal(f.calls.filter(c => c === 'interstitial').length, 1);
  f.controller.stop();
});
test('browser, unknown native platform, missing bridge/methods and disabled flag do not enable native advertising', async () => {
  for (const ua of ['Mozilla/5.0 Android Chrome', 'MedianUnknown/1.0']) {
    const f = await fixture(); f.calls.length = 0; f.state.ua = ua; f.controller.refresh();
    assert.equal(complete(f), 'house'); assert.ok(!f.calls.includes('enable') && !f.calls.includes('interstitial'));
  }
  const f = await fixture(); f.host.bridge = undefined; f.controller.refresh();
  assert.equal(complete(f), 'house');
  assert.equal(complete(f), 'suppressed', 'the house fallback uses the shared cooldown');
  f.state.now += native.INTERSTITIAL_COOLDOWN_MS;
  f.host.bridge = {} as typeof f.bridge; f.controller.refresh(); assert.equal(complete(f), 'house');
  f.state.now += native.INTERSTITIAL_COOLDOWN_MS;
  f.host.bridge = f.bridge; f.state.enabled = false; f.controller.refresh();
  assert.equal(f.calls.at(-1), 'disable'); assert.equal(complete(f), 'house');
  for (const value of [undefined, false, true, '', 'false', 'TRUE']) assert.equal(native.nativeAdsFeatureEnabled(value), false);
  assert.equal(native.nativeAdsFeatureEnabled('true'), true);
});
test('missing native consent capability suppresses both native formats without consuming cooldown', async () => {
  const f = await fixture(new Map(), false, { completeConsent: false }); f.controller.refresh();
  f.calls.length = 0;
  assert.equal(complete(f), 'suppressed');
  f.controller.setPlacement('a', 'saved');
  assert.ok(!f.calls.includes('enable') && !f.calls.includes('interstitial'));
  assert.equal(f.storage.size, 0, 'blocked requests must not consume cooldown');
});

test('native consent runs once before ads at an eligible screen, coalesces requests and preserves the actual response', async () => {
  const f = await fixture(new Map(), false, { completeConsent: false });
  let finish!: (response: unknown) => void;
  let requests = 0;
  f.bridge.request = { consent: () => {
    requests++; f.calls.push('consent');
    return new Promise(resolve => { finish = resolve; });
  } };
  f.calls.length = 0;
  f.controller.refresh();
  const first = f.controller.requestConsent();
  assert.equal(f.controller.requestConsent(), first);
  assert.equal(requests, 1);
  assert.equal(complete(f), 'suppressed');
  assert.equal(f.controller.getConsentStatus().status, 'pending');
  const response = { result: true };
  finish(response);
  assert.equal(await first, 'unverified');
  assert.equal(f.controller.getConsentStatus().response, response);
  f.controller.refresh(); assert.equal(requests, 1, 'an ambiguous response must not trigger a consent prompt loop');
  assert.ok(f.calls.includes('enable'));
  assert.ok(!f.calls.includes('interstitial'));
  const releaseSettings = f.controller.suspend();
  const retry = f.controller.requestConsent();
  assert.equal(requests, 2, 'Settings can explicitly re-request the supported consent flow');
  finish({ success: true }); await retry; releaseSettings();
  assert.equal(complete(f), 'requested');
});

test('native completion dispatches only native commands; response fields never become JS permission or personalization', async () => {
  for (const response of [{ success: true }, { result: true }, { success: false }, { result: false }, undefined, { canRequestAds: true }]) {
    const f = await fixture(new Map(), false, { completeConsent: false, permission: 'unknown' });
    f.bridge.request = { consent: async () => response };
    assert.equal(await f.controller.requestConsent(), 'unverified');
    assert.equal(f.controller.getConsentStatus().response, response);
    assert.equal(complete(f), 'house');
    assert.ok(!f.calls.includes('interstitial') && !f.calls.includes('enable'));
    assert.equal('canRequestAds' in f.controller.getConsentStatus(), false);
  }
});

test('native permission and US region are both required, including after a banner was enabled', async () => {
  for (const [permission, region, blocker] of [
    ['unknown', 'US', 'native-ad-permission-unknown'],
    ['disallowed', 'US', 'native-ad-permission-disallowed'],
    ['allowed', 'excluded', 'ad-region-excluded'],
    ['allowed', 'unknown', 'ad-region-unknown'],
  ] as const) {
    const f = await fixture();
    assert.ok(f.calls.includes('enable'));
    f.state.permission = permission;
    f.state.region = region;
    f.controller.refresh();
    assert.equal(f.calls.at(-1), 'disable');
    assert.ok(f.controller.getDiagnostics().bannerBlockers.includes(blocker));
    assert.equal(f.controller.completeSetupAssistDismissal(f.controller.beginSetupAssistDismissal('a')), 'suppressed');
    assert.equal(complete(f), 'house');
    assert.equal(complete(f), 'suppressed');
    assert.ok(!f.calls.includes('interstitial'));
    f.controller.stop();
  }
});

test('manual Settings consent works with ads disabled without automatic prompts or native ad display', async () => {
  for (const eligible of [true, false]) {
    const f = await fixture(new Map(), false, { enabled: false, eligible });
    let requests = 0;
    f.bridge.request = { consent: async () => { requests++; return { success: true }; } };
    assert.equal(f.controller.canRequestConsent(), true, 'privacy access does not require ad eligibility');
    f.controller.refresh();
    f.controller.setPlacement('a', 'schedule');
    f.controller.setForeground(false); f.controller.setForeground(true);
    assert.equal(requests, 0, 'ads off must not cause automatic consent prompts');
    const releaseSettings = f.controller.suspend();
    assert.equal(await f.controller.requestConsent(), 'unverified');
    assert.equal(requests, 1);
    releaseSettings();
    f.controller.refresh();
    assert.equal(f.storage.size, 0, 'privacy access must not consume the interstitial cooldown');
    complete(f);
    assert.equal(requests, 1);
    assert.ok(!f.calls.includes('enable') && !f.calls.includes('interstitial'));
  }
});

test('consent requests still require foreground authentication, a supported native platform and a matching bridge', async () => {
  for (const ua of ['Chrome Android', 'MedianUnknown/1.0']) {
    const f = await fixture(new Map(), false, { enabled: false }); f.state.ua = ua;
    f.bridge.request = { consent: async () => { assert.fail('unsupported platform'); } };
    assert.equal(f.controller.canRequestConsent(), false);
    assert.equal(await f.controller.requestConsent(), 'unavailable');
  }
  const f = await fixture(new Map(), false, { enabled: false });
  assert.equal(f.controller.canRequestConsent(), false);
  assert.equal(await f.controller.requestConsent(), 'unavailable');
  f.bridge.request = { consent: async () => { assert.fail('unavailable privacy request must not call native'); } };
  f.host.bridge = undefined;
  assert.equal(f.controller.canRequestConsent(), false);
  assert.equal(await f.controller.requestConsent(), 'unavailable');
  f.host.bridge = f.bridge;
  f.controller.setUser(null);
  assert.equal(f.controller.canRequestConsent(), false);
  assert.equal(await f.controller.requestConsent(), 'unavailable');
  f.controller.setUser('a'); f.controller.setForeground(false);
  assert.equal(f.controller.canRequestConsent(), false);
  assert.equal(await f.controller.requestConsent(), 'unavailable');
});

test('consent errors, callback-only bridges and late responses after account switching cannot release ads', async () => {
  const failed = await fixture(new Map(), false, { completeConsent: false });
  failed.bridge.request = { consent: async () => { throw Error('native failure'); } };
  assert.equal(await failed.controller.requestConsent(), 'error');
  assert.equal(complete(failed), 'suppressed');
  const legacy = await fixture(new Map(), false, { completeConsent: false });
  legacy.bridge.request = { consent: (() => undefined) as unknown as () => Promise<unknown> };
  assert.equal(await legacy.controller.requestConsent(), 'error');
  const switched = await fixture(new Map(), false, { completeConsent: false });
  let finish!: (result: unknown) => void;
  switched.bridge.request = { consent: () => new Promise(resolve => { finish = resolve; }) };
  const pending = switched.controller.requestConsent();
  switched.controller.setUser('b');
  finish({ success: true });
  assert.equal(await pending, 'unavailable');
  assert.equal(switched.controller.getConsentStatus().response, undefined);
  assert.equal(switched.controller.getConsentStatus().status, 'idle');
});

test('a consent timeout releases the UI but cannot stack another still-pending native dialog', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await fixture(new Map(), false, { completeConsent: false });
  let finish!: (response: unknown) => void;
  let requests = 0;
  f.bridge.request = { consent: () => { requests++; return new Promise(resolve => { finish = resolve; }); } };
  const pending = f.controller.requestConsent();
  t.mock.timers.tick(15_000);
  assert.equal(await pending, 'error');
  assert.equal(await f.controller.requestConsent(), 'error');
  assert.equal(requests, 1);
  finish({ success: true });
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(f.controller.getConsentStatus().response, undefined, 'late completion after timeout grants nothing');
  assert.equal(complete(f), 'suppressed');
});
test('successful manual save requests once, consumes its ticket, and persists a 600-second account cooldown', async () => {
  const f = await fixture(); f.controller.setPlacement('a', 'setup');
  const ticket = f.controller.beginManualSave('a');
  assert.equal(f.controller.completeManualSave(ticket, { persisted: true, queued: false, editing: false }), 'requested');
  assert.equal(f.controller.completeManualSave(ticket, { persisted: true, queued: false, editing: false }), 'suppressed');
  assert.equal(complete(f), 'suppressed');
  const reloaded = await fixture(f.storage);
  assert.equal(complete(reloaded), 'suppressed');
  reloaded.state.now += native.INTERSTITIAL_COOLDOWN_MS - 1;
  assert.equal(complete(reloaded), 'suppressed');
  reloaded.state.now++;
  assert.equal(complete(reloaded), 'requested');
  assert.equal(reloaded.calls.filter(c => c === 'interstitial').length, 1);
  reloaded.controller.setUser('b');
  await reloaded.controller.requestConsent();
  const b = reloaded.controller.beginManualSave('b');
  assert.equal(reloaded.controller.completeManualSave(b, { persisted: true, queued: false, editing: false }), 'requested');
});

test('manual save and completed Assist dismissal share one persisted cooldown and never schedule a later retry', async () => {
  for (const first of ['manual-save', 'setup-assist']) {
    const f = await fixture();
    const assist = () => f.controller.completeSetupAssistDismissal(f.controller.beginSetupAssistDismissal('a'));
    assert.equal(first === 'manual-save' ? complete(f) : assist(), 'requested');
    assert.equal(f.controller.getDiagnostics().lastInterstitialTrigger, first);
    assert.equal(f.controller.getDiagnostics().lastInterstitialRequestDispatched, true);
    assert.equal(f.controller.getDiagnostics().interstitialCooldownRemainingMs, 600_000);
    assert.equal(first === 'manual-save' ? assist() : complete(f), 'suppressed');
    assert.equal(f.controller.getDiagnostics().lastInterstitialSuppression, 'cooldown');
    assert.equal(f.controller.getDiagnostics().lastInterstitialRequestDispatched, false);
    const reloaded = await fixture(f.storage);
    assert.equal(reloaded.controller.completeSetupAssistDismissal(reloaded.controller.beginSetupAssistDismissal('a')), 'suppressed');
    f.state.now += 599_999;
    assert.equal(assist(), 'suppressed');
    assert.equal(f.controller.getDiagnostics().interstitialCooldownRemainingMs, 1);
    f.state.now++;
    f.controller.refresh(); // Expiry alone must not display an ad.
    assert.equal(f.calls.filter(c => c === 'interstitial').length, 1);
    assert.equal(assist(), 'requested');
    assert.equal(f.calls.filter(c => c === 'interstitial').length, 2);
    f.controller.stop(); reloaded.controller.stop();
  }
});

test('both triggers retain consent, native device, membership and lifecycle guards with explicit suppression diagnostics', async () => {
  const cases = [
    ['not-foreground', (f: Awaited<ReturnType<typeof fixture>>) => f.controller.setForeground(false)],
    ['unsupported-route', (f: Awaited<ReturnType<typeof fixture>>) => f.controller.setRouteSupported(false)],
    ['overlay-open', (f: Awaited<ReturnType<typeof fixture>>) => f.controller.suspend()],
    ['membership-not-verified-rookie', (f: Awaited<ReturnType<typeof fixture>>) => { f.state.eligible = false; }],
    ['advertising-disabled-for-account', (f: Awaited<ReturnType<typeof fixture>>) => { f.state.enabled = false; }],
    ['device-not-authorized', (f: Awaited<ReturnType<typeof fixture>>) => { f.state.device = false; }],
    ['interstitial-bridge-unavailable', (f: Awaited<ReturnType<typeof fixture>>) => { Reflect.deleteProperty(f.bridge, 'showInterstitialIfReady'); }],
  ] as const;
  for (const ua of ['MedianAndroid/1.0 Android', 'MedianIOS/1.0']) {
    for (const [reason, change] of cases) {
      const f = await fixture(undefined, false, { ua }); change(f);
      const result = f.controller.completeSetupAssistDismissal(f.controller.beginSetupAssistDismissal('a'));
      assert.equal(result, 'suppressed');
      const diagnostics = f.controller.getDiagnostics();
      assert.equal(diagnostics.lastInterstitialTrigger, 'setup-assist');
      assert.equal(diagnostics.lastInterstitialSuppression, reason);
      assert.equal(diagnostics.lastInterstitialRequestDispatched, false);
      assert.equal(f.storage.size, 0);
      assert.ok(!f.calls.includes('interstitial'));
      f.controller.stop();
    }
  }
  const f = await fixture(); complete(f, { queued: true });
  assert.equal(f.controller.getDiagnostics().lastInterstitialSuppression, 'offline-save-queued');
  complete(f, { persisted: false });
  assert.equal(f.controller.getDiagnostics().lastInterstitialSuppression, 'save-failed-or-no-write');
  f.controller.stop();
});
test('failed/queued/no-write saves and active editing cannot request ads', async () => {
  for (const outcome of [{ persisted: false }, { queued: true }, { editing: true }]) {
    const f = await fixture(); assert.equal(complete(f, outcome), 'suppressed'); assert.equal(f.storage.size, 0);
  }
});
test('intervening input, navigation, suspension, account changes and loss of eligibility cancel save opportunities', async () => {
  for (const cancel of [
    (f: Awaited<ReturnType<typeof fixture>>) => f.controller.noteActivity(),
    (f: Awaited<ReturnType<typeof fixture>>) => f.controller.setPlacement('a', 'setup'),
    (f: Awaited<ReturnType<typeof fixture>>) => f.controller.suspend(),
    (f: Awaited<ReturnType<typeof fixture>>) => f.controller.setUser('b'),
    (f: Awaited<ReturnType<typeof fixture>>) => { f.state.eligible = false; },
  ]) {
    const f = await fixture(); const ticket = f.controller.beginManualSave('a'); cancel(f);
    assert.equal(f.controller.completeManualSave(ticket, { persisted: true, queued: false, editing: false }), 'suppressed');
    assert.equal(f.storage.size, 0);
  }
});
test('overlapping saves and reentrant bridge callbacks cannot dispatch duplicate requests', async () => {
  const f = await fixture(); const first = f.controller.beginManualSave('a');
  const second = f.controller.beginManualSave('a');
  assert.equal(f.controller.completeManualSave(first, { persisted: true, queued: false, editing: false }), 'suppressed');
  f.bridge.showInterstitialIfReady = () => { f.calls.push('interstitial'); assert.equal(complete(f), 'suppressed'); };
  assert.equal(f.controller.completeManualSave(second, { persisted: true, queued: false, editing: false }), 'requested');
  assert.equal(f.calls.filter(c => c === 'interstitial').length, 1);
});
test('bridge exceptions/no-fill and unusable storage never fall back to an immediate house modal', async () => {
  const f = await fixture();
  f.bridge.showInterstitialIfReady = () => { throw Error('native unavailable'); };
  assert.equal(complete(f), 'suppressed');
  assert.equal(complete(f), 'suppressed');
  const noFill = await fixture(); assert.equal(complete(noFill), 'requested'); // void means requested, not displayed.
  for (const raw of ['bad', '', '-10', String(2_000_000)]) {
    const invalid = await fixture(new Map([['onlyfast_admob_interstitial_v1:a', raw]]));
    assert.equal(complete(invalid), 'suppressed');
  }
  const storage = new Map<string, string>(); storage.set = () => { throw Error('storage denied'); };
  assert.equal(complete(await fixture(storage)), 'suppressed');
});

test('lifecycle handles late bridge injection, preserves readiness callbacks, background/resume and cleanup', async () => {
  const f = await fixture(); f.host.bridge = undefined; f.controller.refresh();
  const host = Object.assign(new EventTarget(), { median_library_ready: () => { callbacks++; } });
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let callbacks = 0; const previous = host.median_library_ready;
  let authChanged = (_id: string | null) => {};
  let finish!: (id: string) => void;
  const stop = native.watchNativeAds(f.controller, {
    session: () => new Promise<string>(resolve => { finish = resolve; }),
    onAuthChange: (listener: typeof authChanged) => { authChanged = listener; return () => { authChanged = () => {}; }; },
  }, host, page);
  try {
    authChanged('b'); finish('a'); await Promise.resolve();
    f.controller.setPlacement('b', 'home'); f.host.bridge = f.bridge;
    host.median_library_ready(); await f.controller.requestConsent(); assert.equal(callbacks, 1); assert.equal(f.calls.at(-1), 'enable');
    page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange'));
    assert.equal(f.calls.at(-1), 'disable');
    page.visibilityState = 'visible'; page.dispatchEvent(new Event('visibilitychange'));
    assert.equal(f.calls.at(-1), 'enable');
    const ticket = f.controller.beginManualSave('b'); page.dispatchEvent(new Event('input'));
    assert.equal(f.controller.completeManualSave(ticket, { persisted: true, queued: false, editing: false }), 'suppressed');
  } finally { stop(); }
  assert.equal(host.median_library_ready, previous);
  const count = f.calls.length; host.dispatchEvent(new Event('focus')); assert.equal(f.calls.length, count);
});

test('real membership invalidation prevents resume advertising until current-account verification succeeds again', async () => {
  trusted.setTrustedAuthorization('a', null, {});
  const f = await fixture(new Map(), true);
  const host = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let authChanged = (_id: string | null) => {};
  const stop = native.watchNativeAds(f.controller, {
    session: async () => 'a', onAuthChange: (listener: typeof authChanged) => { authChanged = listener; return () => {}; },
  }, host, page);
  try {
    await Promise.resolve();
    assert.equal(ads.shouldShowAds({ id: 'a' }), true, 'initial identity read preserves already-verified evidence');
    authChanged('a');
    assert.equal(ads.shouldShowAds({ id: 'a' }), false);
    assert.equal(f.calls.at(-1), 'disable');
    trusted.setTrustedAuthorization('a', null, {}); host.dispatchEvent(new Event('membership-updated'));
    assert.equal(f.calls.at(-1), 'enable');
    host.dispatchEvent(new Event('blur'));
    assert.equal(f.calls.at(-1), 'disable');
    host.dispatchEvent(new Event('focus'));
    assert.equal(ads.shouldShowAds({ id: 'a' }), false);
    assert.equal(f.calls.at(-1), 'disable');
    trusted.setTrustedAuthorization('a', null, {}); host.dispatchEvent(new Event('membership-updated'));
    assert.equal(f.calls.at(-1), 'enable');
  } finally { stop(); trusted.clearTrustedMembership(); }
});

const dashboardSource = readFileSync(new URL('../src/components/SetupDashboard.tsx', import.meta.url), 'utf8');
function dashboardFunction(name: string, bindings: Record<string, unknown>) {
  const ast = ts.createSourceFile('dashboard.tsx', dashboardSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration: ts.VariableDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) declaration = node;
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.ok(declaration);
  const js = ts.transpileModule(`const ${declaration.getText(ast)}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...Object.keys(bindings), `${js}; return ${name}`)(...Object.values(bindings));
}

function dashboardSaveClosedEffect(bindings: Record<string, unknown>) {
  const ast = ts.createSourceFile('dashboard.tsx', dashboardSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useLayoutEffect' &&
        node.arguments[0]?.getText(ast).includes('pendingSaveAd.current')) callback = node.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(ast); assert.ok(callback);
  const js = ts.transpileModule(`const effect = ${callback.getText(ast)}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...Object.keys(bindings), `${js}; return effect`)(...Object.values(bindings));
}

test('actual save routine distinguishes persisted, queued, failed and empty saves without changing queued success', async () => {
  for (const mode of ['persisted', 'queued', 'failed', 'empty']) {
    const queued: unknown[] = []; const noop = () => {};
    const save = dashboardFunction('performSave', {
      trackEvent: () => {},
      user: { id: 'a' }, effectiveTier: 'team', sportsmanReadOnly: false, currentClassSaveRestricted: false, setSaving: noop, setSaveMessage: noop,
      savedMeta: { ids: {} }, ALL_SLOTS: mode === 'empty' ? [] : ['base'], deletedSessionSlots: {},
      isRealSession: () => true, tabHasData: () => true, setups: { base: {} }, activeTab: 'base',
      buildPayload: () => ({ user_id: 'a' }), dbInsert: async (payload: Record<string, unknown>) => {
        if (mode === 'queued' || mode === 'failed') throw Error(mode);
        return payload;
      },
      isNetworkError: (error: Error) => error.message === 'queued',
      enqueuePending: (item: object) => { const operation = { ...item, id: 'pending-row' }; queued.push(operation); return operation; },
      confirmPendingSave, setupSyncError, saveAdContext: { current: { userId: 'a' } },
      removePending: () => { queued.splice(0, 1); },
      setSavedMeta: noop, lastOpenedSetupKey: () => 'last', localStorage: { setItem: noop },
      setSetups: noop, setRefreshTrigger: noop, setPendingCount: noop, readPendingQueue: () => queued,
    });
    const result = await save('Race', true); // Autosave path must never invoke the native controller.
    if (mode === 'failed') assert.equal(result, null);
    else assert.deepEqual(result, { persisted: mode === 'persisted', queued: mode === 'queued' });
    assert.equal(queued.length, mode === 'queued' || mode === 'failed' ? 1 : 0, 'failed writes retain their owner-bound recovery operation');
  }
});

test('actual manual-save hook preserves web fallback and avoids native/house stacking and late editing interruptions', async () => {
  for (const mode of ['native', 'browser', 'flag-off', 'house-only', 'consent', 'failed', 'queued', 'editing', 'activity', 'switched']) {
    const f = await fixture(undefined, false, { houseOnly: mode === 'house-only' }); f.controller.setPlacement('a', 'setup');
    if (mode === 'browser') f.state.ua = 'Chrome';
    if (mode === 'flag-off') f.state.enabled = false;
    if (mode === 'consent') { f.bridge.request = { consent: async () => { throw Error('native failure'); } }; await f.controller.requestConsent(); }
    const noop = () => {};
    const context = { current: { userId: 'a', activeView: 'setup', saveModalOpen: mode !== 'editing' } };
    const pendingSaveAd = { current: null };
    const submit = dashboardFunction('handleSaveModalSubmit', {
      user: { id: 'a' }, nativeAds: f.controller,
      performSave: async () => {
        if (mode === 'activity') f.controller.noteActivity();
        if (mode === 'switched') f.controller.setUser('b');
        return mode === 'failed' ? null : { persisted: mode !== 'queued', queued: mode === 'queued' };
      },
      setSaveModalOpen: () => { context.current.saveModalOpen = false; }, saveThenClear: false, doClearAllTabs: noop,
      saveAdContext: context, pendingSaveAd,
    });
    await submit('Race');
    assert.equal(f.calls.filter(c => c === 'interstitial').length, 0, 'never call the bridge before the modal-close commit');
    const commitClose = dashboardSaveClosedEffect({ saveModalOpen: false, pendingSaveAd, saveAdContext: context,
      nativeAds: f.controller });
    assert.equal(f.controller.getHouseAds().interstitialUser, null, 'never open the house ad before the modal-close commit');
    commitClose(); commitClose(); // React effect replays must not consume a second opportunity.
    assert.equal(f.calls.filter(c => c === 'interstitial').length, mode === 'native' ? 1 : 0, mode);
    assert.equal(f.controller.getHouseAds().interstitialUser === 'a', ['browser', 'flag-off', 'house-only'].includes(mode), mode);
  }
});


test('rollout account selection uses the resolved Auth UUID; all other accounts retain house fallback', async () => {
  assert.equal(native.nativeAdsRolloutEnabled('true', native.NATIVE_ADS_ROLLOUT_USER_ID), true);
  for (const value of [undefined, 'false', false, true]) assert.equal(native.nativeAdsRolloutEnabled(value, native.NATIVE_ADS_ROLLOUT_USER_ID), false);
  assert.equal(native.NATIVE_ADS_ROLLOUT_USER_ID, '4b9864ff-2195-4be0-83a4-39308446577e');
  for (const userId of ['a', 'other-rookie', 'test@test.com', 'rookie@test.com', '58a1db2f-8d4d-412e-afe5-abadf57f6ae1', null]) {
    assert.equal(native.nativeAdsRolloutEnabled('true', userId), false);
    const f = await fixture(new Map(), false, { rollout: true });
    f.controller.setUser(userId); f.controller.setPlacement(userId, 'home');
    assert.ok(!f.calls.includes('enable'));
    if (userId) assert.equal(f.controller.completeManualSave(f.controller.beginManualSave(userId),
      { persisted: true, queued: false, editing: false }), 'house');
    assert.ok(!f.calls.includes('interstitial'));
  }
});

test('only the rollout UUID plus current trusted Rookie evidence and a verified device can dispatch on either platform', async () => {
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  for (const ua of ['MedianAndroid/1.0 Android', 'MedianIOS/1.0']) {
    trusted.clearTrustedMembership();
    const f = await fixture(new Map(), true, { ua, rollout: true });
    f.controller.setUser(id); f.controller.setPlacement(id, 'home');
    assert.ok(!f.calls.includes('enable'), 'no default Rookie authorization');
    trusted.setTrustedAuthorization(id, null, {}); f.controller.refresh();
    await f.controller.requestConsent();
    assert.ok(f.calls.includes('enable'));
    const save = () => f.controller.completeManualSave(f.controller.beginManualSave(id), { persisted: true, queued: false, editing: false });
    f.state.device = false; f.controller.refresh();
    assert.equal(f.calls.at(-1), 'disable'); assert.equal(save(), 'suppressed');
    assert.equal(f.storage.size, 0);
    f.state.device = true; f.controller.refresh();
    assert.equal(save(), 'requested'); assert.equal(save(), 'suppressed');
    const diagnostic = f.controller.getDiagnostics();
    assert.equal(diagnostic.rolloutAccount, true); assert.equal(diagnostic.eligible, true);
    assert.equal(diagnostic.consentRequestCompleted, true); assert.equal(diagnostic.bridgeAvailable, true);
    assert.equal(diagnostic.bannerCommandDispatched, true); assert.equal(diagnostic.interstitialCommandDispatched, true);
    assert.equal(diagnostic.adDisplayed, 'unknown');
    for (const [row, grants] of [[paid('pro'), {}], [paid('teams'), {}], [null, { has_admin_full_access: true }],
      [null, { promo_access_level: 'ambassador' }], [null, { promo_access_level: 'ad_free' }]] as const) {
      trusted.setTrustedAuthorization(id, row, grants); f.controller.refresh();
      assert.equal(f.calls.at(-1), 'disable'); assert.equal(save(), 'suppressed');
    }
    trusted.clearTrustedMembership();
  }
});

const testAdvertisingId = '11111111-2222-4333-8444-555555555555';
async function advertisingHash(id: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
function deviceUpdate(device: InstanceType<typeof native.NativeAdTestDevice>, platform: 'android' | 'ios',
  host: { deviceInfo: () => Promise<unknown> }) {
  return new Promise<void>(resolve => device.prepare(platform, host, resolve));
}

test('registered-device gate matches platform-specific advertising IDs without persisting or authorizing a different native host', async () => {
  const hash = await advertisingHash(testAdvertisingId);
  for (const platform of ['android', 'ios'] as const) {
    const gate = new native.NativeAdTestDevice({ android: [hash], ios: [hash] });
    const host = { deviceInfo: async () => ({ platform, appId: 'app.onlyfast', [platform === 'android' ? 'gaid' : 'idfa']: testAdvertisingId.toUpperCase() }) };
    await deviceUpdate(gate, platform, host);
    assert.equal(gate.getStatus(), 'matched'); assert.equal(gate.allowed(platform, host), true);
    assert.equal(gate.allowed(platform === 'android' ? 'ios' : 'android', host), false);
    assert.equal(gate.allowed(platform, { ...host }), false);
  }
});

test('missing, zeroed, foreign-app and unregistered advertising IDs fail closed; installation IDs are never substituted', async () => {
  const hash = await advertisingHash(testAdvertisingId);
  for (const info of [undefined, {}, { platform: 'android', appId: 'app.onlyfast', installationId: testAdvertisingId },
    { platform: 'android', appId: 'app.onlyfast', gaid: '00000000-0000-0000-0000-000000000000' },
    { platform: 'android', appId: 'other.app', gaid: testAdvertisingId },
    { platform: 'ios', appId: 'app.onlyfast', gaid: testAdvertisingId },
    { platform: 'android', appId: 'app.onlyfast', gaid: '11111111-2222-4333-8444-555555555556' }]) {
    const gate = new native.NativeAdTestDevice({ android: [hash], ios: [] });
    const host = { deviceInfo: async () => info };
    await deviceUpdate(gate, 'android', host);
    assert.equal(gate.allowed('android', host), false);
    assert.notEqual(gate.getStatus(), 'matched');
  }
  const gate = new native.NativeAdTestDevice();
  const host = { deviceInfo: async () => { assert.fail('no registered iOS device'); } };
  gate.prepare('ios', host, () => {});
  assert.equal(gate.getStatus(), 'no-registered-device'); assert.equal(gate.allowed('ios', host), false);
});

test('device errors, timeouts and late native host responses never release advertising', async t => {
  const hash = await advertisingHash(testAdvertisingId);
  const gate = new native.NativeAdTestDevice({ android: [hash], ios: [] });
  const failed = { deviceInfo: async () => { throw Error('native failure'); } };
  await deviceUpdate(gate, 'android', failed); assert.equal(gate.allowed('android', failed), false);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish!: (value: unknown) => void;
  const delayed = { deviceInfo: () => new Promise(resolve => { finish = resolve; }) };
  const pending = deviceUpdate(gate, 'android', delayed);
  t.mock.timers.tick(10_000); await pending;
  finish({ platform: 'android', appId: 'app.onlyfast', gaid: testAdvertisingId });
  await Promise.resolve();
  assert.equal(gate.getStatus(), 'device-info-error'); assert.equal(gate.allowed('android', delayed), false);
});


test('background/account invalidation clears device evidence and ignores pending native results', async () => {
  const hash = await advertisingHash(testAdvertisingId);
  const gate = new native.NativeAdTestDevice({ android: [hash], ios: [] });
  const host = { deviceInfo: async () => ({ platform: 'android', appId: 'app.onlyfast', gaid: testAdvertisingId }) };
  await deviceUpdate(gate, 'android', host); assert.equal(gate.allowed('android', host), true);
  gate.reset(); assert.equal(gate.allowed('android', host), false); assert.equal(gate.getStatus(), 'idle');
  let finish!: (value: unknown) => void;
  let updates = 0;
  const pending = { deviceInfo: () => new Promise(resolve => { finish = resolve; }) };
  gate.prepare('android', pending, () => { updates++; });
  gate.reset(); finish({ platform: 'android', appId: 'app.onlyfast', gaid: testAdvertisingId });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(gate.allowed('android', pending), false); assert.equal(updates, 0);
});

test('phone-session fallback permits only omitted Android GAID in the original app and clears on reset', async () => {
  const hash = await advertisingHash(testAdvertisingId);
  let verified = true;
  let checks = 0;
  const gate = new native.NativeAdTestDevice({ android: [hash], ios: [] }, async () => { checks++; return verified; });
  const host = { deviceInfo: async () => ({ platform: 'android', appId: 'app.onlyfast' }) };
  await deviceUpdate(gate, 'android', host);
  assert.equal(gate.allowed('android', host), true);
  assert.equal(gate.getStatus(), 'registered-phone-session');
  gate.reset(); verified = false;
  await deviceUpdate(gate, 'android', host);
  assert.equal(gate.getStatus(), 'phone-session-not-authorized');
  assert.equal(gate.allowed('android', host), false);
  const priorChecks = checks;
  for (const info of [undefined, {}, { platform: 'android', appId: 'other.app' },
    { platform: 'ios', appId: 'app.onlyfast' },
    ...['', null, 'invalid', '00000000-0000-0000-0000-000000000000',
      '11111111-2222-4333-8444-555555555556'].map(gaid => ({ platform: 'android', appId: 'app.onlyfast', gaid }))]) {
    const other = { deviceInfo: async () => info };
    await deviceUpdate(gate, 'android', other);
    assert.equal(gate.allowed('android', other), false);
  }
  assert.equal(checks, priorChecks); // Never bypass an explicit nonmatching/opted-out ID.
  gate.prepare('ios', host, () => {});
  assert.equal(gate.getStatus(), 'no-registered-device');
  assert.equal(checks, priorChecks);
});

test('phone-session authorization verifies the original JWT remotely and rejects another session, user, malformed claims and auth failures', async () => {
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  const sessionId = testAdvertisingId; // Fixture only; no production session identifier.
  const hash = await advertisingHash(sessionId);
  const jwt = (sub = id, sid: unknown = sessionId) => `header.${btoa(JSON.stringify({ sub, session_id: sid }))}.signature`;
  const authFixture = () => {
    const state = { token: jwt(), current: jwt(), user: id, error: false, sessionError: false, checked: '' };
    let reads = 0;
    const auth = {
      getSession: async () => ({ error: state.sessionError ? Error('session') : null,
        data: { session: { user: { id }, access_token: reads++ ? state.current : state.token } } }),
      getUser: async (token: string) => { state.checked = token; return {
        data: { user: { id: state.user } }, error: state.error ? Error('unverified') : null,
      }; },
    } as unknown as Parameters<typeof native.verifyNativeAdPhoneSession>[0];
    return { state, auth };
  };
  const valid = authFixture();
  assert.equal(await native.verifyNativeAdPhoneSession(valid.auth, id, hash), true);
  assert.equal(valid.state.checked, valid.state.token);
  for (const mutate of [
    (s: ReturnType<typeof authFixture>['state']) => { s.current = jwt(id, '11111111-2222-4333-8444-555555555556'); },
    (s: ReturnType<typeof authFixture>['state']) => { s.user = 'other'; },
    (s: ReturnType<typeof authFixture>['state']) => { s.error = true; },
    (s: ReturnType<typeof authFixture>['state']) => { s.sessionError = true; },
    (s: ReturnType<typeof authFixture>['state']) => { s.token = jwt('other'); },
    (s: ReturnType<typeof authFixture>['state']) => { s.token = jwt(id, null); },
    (s: ReturnType<typeof authFixture>['state']) => { s.token = 'broken'; },
    (s: ReturnType<typeof authFixture>['state']) => { s.token = jwt(id, '11111111-2222-4333-8444-555555555556'); },
  ]) {
    const f = authFixture(); mutate(f.state);
    assert.equal(await native.verifyNativeAdPhoneSession(f.auth, id, hash), false);
  }
});

test('same-user auth events invalidate cached device authorization before another dispatch', async () => {
  const f = await fixture();
  let allowed = true;
  const controller = new native.NativeAdsController({
    nativeAdPermission: () => 'allowed',
    adRegion: () => 'US',
    enabled: () => true, eligible: () => true, userAgent: () => f.state.ua, bridge: () => f.bridge,
    now: Date.now, storage: () => ({ getItem: () => null, setItem: () => {} }),
    deviceAllowed: () => allowed, resetDevice: () => { allowed = false; },
  });
  controller.setUser('a'); controller.setForeground(true); controller.setRouteSupported(true);
  controller.setPlacement('a', 'home'); await controller.requestConsent();
  allowed = true; controller.refresh();
  assert.equal(controller.getDiagnostics().bannerCommandDispatched, true);
  controller.setUser('a');
  assert.equal(controller.getDiagnostics().deviceAllowed, false);
  assert.equal(controller.completeManualSave(controller.beginManualSave('a'),
    { persisted: true, queued: false, editing: false }), 'suppressed');
  controller.stop();
});

test('stock test rollout keeps house fallback when region is unknown and never queues a later interstitial', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const calls: string[] = [];
  const storage = new Map<string, string>();
  const delayedDisplays: Array<() => void> = [];
  const host = Object.assign(new EventTarget(), { localStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); calls.push('cooldown'); },
  }, median: { admob: {
    banner: { enable: () => calls.push('enable'), disable: () => calls.push('disable') },
    showInterstitialIfReady: () => delayedDisplays.push(() => calls.push('interstitial')),
    request: { consent: async () => { calls.push('consent'); return { result: true }; } },
  } } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: host });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector: () => null, querySelectorAll: () => [] } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'MedianAndroid/1.0 Android', maxTouchPoints: 0 } });
  const controller = native.nativeAds;
  try {
    controller.setForeground(true); controller.setRouteSupported(true);
    for (const [id, row, verified] of [['other-rookie', null, true], [native.NATIVE_ADS_ROLLOUT_USER_ID, paid('pro'), true],
      [native.NATIVE_ADS_ROLLOUT_USER_ID, null, false]] as const) {
      trusted.clearTrustedMembership(); controller.setUser(id);
      if (verified) trusted.setTrustedAuthorization(id, row, {});
      controller.setPlacement(id, 'home'); controller.refresh();
      assert.equal(controller.getDiagnostics().eligible && controller.getDiagnostics().enabled, false);
      assert.ok(!calls.includes('enable') && !calls.includes('interstitial') && !calls.includes('consent'));
    }
    const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
    trusted.setTrustedAuthorization(id, null, {}); controller.refresh();
    assert.ok(!calls.includes('consent'), 'unknown region does not prompt automatically');
    await controller.requestConsent();
    const snapshot = controller.getDiagnostics();
    assert.equal(snapshot.eligible, true); assert.equal(snapshot.consentRequestCompleted, true);
    assert.equal(snapshot.device, 'idle'); assert.equal(snapshot.deviceAllowed, false);
    assert.equal(snapshot.advertisingPermission, 'unknown');
    assert.equal(snapshot.permissionEnforcement, 'median-native-sdk');
    assert.ok(snapshot.bannerBlockers.includes('ad-region-unknown'));
    controller.setPlacement(id, 'setup');
    const save = () => controller.completeManualSave(controller.beginManualSave(id), { persisted: true, queued: false, editing: false });
    assert.equal(save(), 'house');
    controller.closeHouseInterstitial();
    assert.equal(save(), 'suppressed');
    assert.equal(controller.getDiagnostics().lastInterstitialSuppression, 'cooldown');
    assert.equal(controller.completeSetupAssistDismissal(controller.beginSetupAssistDismissal(id)), 'suppressed');
    controller.setPlacement(id, 'saved');
    for (const display of delayedDisplays) display();
    assert.equal(delayedDisplays.length, 0);
    assert.ok(!calls.includes('enable') && !calls.includes('interstitial'));
    assert.equal(calls.filter(call => call === 'cooldown').length, 1);
    controller.setForeground(false); assert.equal(controller.getDiagnostics().device, 'idle');
  } finally {
    controller.stop(); trusted.clearTrustedMembership();
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else Reflect.deleteProperty(globalThis, 'window');
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument); else Reflect.deleteProperty(globalThis, 'document');
    if (previousNavigator) Object.defineProperty(globalThis, 'navigator', previousNavigator); else Reflect.deleteProperty(globalThis, 'navigator');
  }
});

test('stock release calls documented commands on both platforms after native flow and US region, preserving exclusions', async () => {
  const previous = ['window', 'document', 'navigator', 'fetch'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async () => ({ ok: true, json: async () => ({ region: 'US' }) }) });
  try {
    for (const ua of ['MedianAndroid/1.0 Android', 'MedianIOS/1.0 iPhone']) {
      const calls: string[] = [];
      const bridge = { banner: { enable: () => calls.push('banner'), disable: () => calls.push('hide') },
        showInterstitialIfReady: () => calls.push('interstitial'),
        request: { consent: async () => ({ result: true }), tracking: async () => ({ status: 'denied' }) } };
      Object.defineProperty(globalThis, 'window', { configurable: true, value: Object.assign(new EventTarget(), {
        location: { origin: 'https://onlyfast.app' }, localStorage: { getItem: () => null, setItem() {} },
        median: { admob: bridge, deviceInfo: () => { assert.fail('Held mode must not request device identifiers'); } },
        onlyfastAdmob: { postMessage: () => calls.push('experimental-bridge') },
      }) });
      Object.defineProperty(globalThis, 'document', { configurable: true, value: {} });
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: ua, maxTouchPoints: 5 } });
      const live = loadModule<typeof native>('../src/lib/nativeAds.ts', {
        './ads': ads, './nativeEnvironment': environment, './trustedMembership': trusted, './supabase': { supabase: {} },
        './nativeBannerSafety': { nativeBannerIsSafe: () => true, nativeBannerBlocker: () => null, nativeConsentScreenBlocker: () => null, nativeScreenDiagnostics: () => null, houseInterstitialIsSafe: () => true }, './nativeAdsMode': adsMode,
      }, { VITE_MEDIAN_ADMOB_ENABLED: 'true', VITE_MEDIAN_ADMOB_MODE: 'production', PROD: true, ONLYFAST_ADS_DEPLOYMENT: 'production' }).nativeAds;
      const id = 'another-authenticated-rookie';
      trusted.setTrustedAuthorization(id, null, {});
      live.setUser(id); live.setForeground(true); live.setRouteSupported(true); live.setPlacement(id, 'setup');
      await live.requestConsent();
      assert.ok(calls.includes('banner'), ua);
      assert.equal(live.getDiagnostics().mode, 'production');
      assert.equal(live.getDiagnostics().advertisingPermission, 'unknown');
      assert.equal(live.getDiagnostics().adDisplayed, 'unknown');
      assert.equal(live.getHouseAds().bannerUser, null);
      assert.equal(live.getHouseAds().nativeBannerUser, id);
      assert.equal(live.completeManualSave(live.beginManualSave(id), { persisted: true, queued: false, editing: false }), 'requested');
      const dispatched = calls.filter(call => call === 'interstitial').length;
      for (const [row, grants] of [[paid('pro'), {}], [paid('teams'), {}], [null, { has_admin_full_access: true }],
        [null, { promo_access_level: 'ad_free' }], [null, { promo_access_level: 'ambassador' }]] as const) {
        trusted.setTrustedAuthorization(id, row, grants); live.refresh();
        assert.equal(live.getDiagnostics().eligible, false);
        assert.equal(live.completeSetupAssistDismissal(live.beginSetupAssistDismissal(id)), 'suppressed');
      }
      assert.equal(calls.filter(call => call === 'interstitial').length, dispatched);
      assert.ok(!calls.includes('experimental-bridge'));
      live.stop(); trusted.clearTrustedMembership();
    }
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name);
    }
    trusted.clearTrustedMembership();
  }
});

test('actual controlled production singleton authorizes only the Android tester and registered device, leaving every other account on house ads', async () => {
  const previous = ['window', 'document', 'navigator', 'fetch', 'crypto'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const realDigest = crypto.subtle.digest.bind(crypto.subtle);
  // Model the registered fixture phone's hash at the native boundary, without
  // publishing a real advertising ID. Other identifiers use real SHA-256.
  const registeredHash = 'b852c51655b137b99f626bce5bb63a4757787247d602e6954cb6afc042eb29f4';
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { subtle: { digest: async (algorithm: string, bytes: Uint8Array) =>
    new TextDecoder().decode(bytes) === testAdvertisingId ? Uint8Array.from(registeredHash.match(/../g)!, pair => parseInt(pair, 16)).buffer : realDigest(algorithm, bytes),
  } } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async () => ({ ok: true, json: async () => ({ region: 'US' }) }) });
  const calls: string[] = []; let gaid = testAdvertisingId;
  const storage = new Map<string, string>();
  const bridge = { banner: { enable: () => calls.push('enable'), disable: () => calls.push('disable') },
    request: { consent: async () => { calls.push('consent'); return { result: false }; },
      tracking: async () => { calls.push('tracking'); return { status: 'denied' }; } },
    showInterstitialIfReady: () => calls.push('interstitial') };
  const browser = Object.assign(new EventTarget(), { location: { origin: 'https://onlyfast.app' },
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
    median: { admob: bridge, deviceInfo: async () => { calls.push('device'); return { platform: 'android', appId: 'app.onlyfast', gaid }; } },
  });
  const deviceNavigator = { userAgent: 'MedianAndroid Android', maxTouchPoints: 5 };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: deviceNavigator });
  const controlled = loadModule<typeof native>('../src/lib/nativeAds.ts', {
    './ads': ads, './nativeEnvironment': environment, './trustedMembership': trusted, './supabase': { supabase: {} },
    './nativeBannerSafety': { nativeBannerIsSafe: () => true, nativeBannerBlocker: () => null, nativeConsentScreenBlocker: () => null, nativeScreenDiagnostics: () => null, houseInterstitialIsSafe: () => true }, './nativeAdsMode': adsMode,
  }, { VITE_MEDIAN_ADMOB_ENABLED: 'true', VITE_MEDIAN_ADMOB_MODE: 'android-test', PROD: true, DEV: false, ONLYFAST_ADS_DEPLOYMENT: 'production' }).nativeAds;
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  const save = () => controlled.completeManualSave(controlled.beginManualSave(id), { persisted: true, queued: false, editing: false });
  try {
    trusted.clearTrustedMembership(); controlled.setForeground(true); controlled.setRouteSupported(true);
    controlled.setUser(id); controlled.setPlacement(id, 'home');
    await settle(); assert.ok(!calls.includes('enable') && !calls.includes('consent'), 'unknown membership cannot authorize the tester');
    const recordedTrial = { ...paid('pro'), status: 'trialing', current_period_end: '2026-07-06T19:30:43Z' };
    trusted.setTrustedAuthorization(id, recordedTrial, {}, 'rookie'); controlled.refresh(); await settle();
    assert.equal(controlled.getDiagnostics().eligible, false, 'a past date and simulated Rookie selection cannot override an unconfirmed Stripe trial');
    assert.ok(!calls.includes('enable') && !calls.includes('interstitial'));
    // Mirror the provider-confirmed canceled state; never fabricate an ad grant.
    trusted.setTrustedAuthorization(id, { ...recordedTrial, status: 'canceled' }, {}, 'rookie'); controlled.refresh(); await settle();
    assert.equal(controlled.getDiagnostics().eligible, true, 'provider-confirmed cancellation removes the stale paid exclusion');
    assert.equal(controlled.getDiagnostics().mode, 'android-test');
    assert.equal(controlled.getDiagnostics().device, 'matched');
    assert.equal(calls.filter(call => call === 'enable').length, 1);
    assert.equal(controlled.getHouseAds().bannerUser, null); assert.equal(controlled.getHouseAds().nativeBannerUser, id);
    assert.equal(controlled.canViewDiagnostics(id), true); assert.equal(controlled.canViewDiagnostics('ordinary-rookie'), false);
    assert.equal(controlled.runDevelopmentTest('interstitial').reason, 'development-test-mode-required');
    controlled.refresh(); assert.equal(calls.filter(call => call === 'enable').length, 1);
    controlled.setPlacement(id, 'setup'); assert.equal(save(), 'requested');
    assert.equal(controlled.getHouseAds().interstitialUser, null, 'a native opportunity cannot stack a house modal');
    assert.equal(controlled.completeSetupAssistDismissal(controlled.beginSetupAssistDismissal(id)), 'suppressed');
    assert.equal(controlled.getDiagnostics().lastInterstitialSuppression, 'cooldown');
    assert.equal(calls.filter(call => call === 'interstitial').length, 1);
    assert.equal(controlled.getDiagnostics().adDisplayed, 'unknown');
    for (const [row, grants] of [[paid('pro'), {}], [paid('teams'), {}], [null, { has_admin_full_access: true }],
      [null, { promo_access_level: 'ambassador' }], [null, { promo_access_level: 'ad_free' }], [null, { promo_access_level: 'pro' }]] as const) {
      trusted.setTrustedAuthorization(id, row, grants); controlled.refresh();
      assert.equal(controlled.getDiagnostics().eligible, false); assert.equal(save(), 'suppressed');
      assert.equal(controlled.getHouseAds().bannerUser, null); assert.equal(controlled.getHouseAds().nativeBannerUser, null);
      trusted.setTrustedAuthorization(id, row, grants, 'rookie'); controlled.refresh();
      assert.equal(controlled.getDiagnostics().eligible, false, 'a test selection cannot erase the underlying ad exemption');
      assert.equal(save(), 'suppressed');
    }
    controlled.setUser('ordinary-rookie'); trusted.setTrustedAuthorization('ordinary-rookie', null, {});
    controlled.setPlacement('ordinary-rookie', 'setup'); await settle();
    assert.equal(controlled.getDiagnostics().enabled, false); assert.equal(controlled.canViewDiagnostics('ordinary-rookie'), false);
    assert.equal(controlled.getHouseAds().bannerUser, 'ordinary-rookie');
    assert.equal(controlled.completeManualSave(controlled.beginManualSave('ordinary-rookie'), { persisted: true, queued: false, editing: false }), 'house');
    controlled.closeHouseInterstitial();
    for (const ua of ['MedianIOS iPhone', 'Chrome Android']) {
      deviceNavigator.userAgent = ua; controlled.setUser(id); trusted.setTrustedAuthorization(id, null, {});
      controlled.setPlacement(id, 'home'); await settle();
      assert.equal(controlled.getDiagnostics().enabled, false, ua); assert.equal(controlled.getHouseAds().bannerUser, id);
    }
    deviceNavigator.userAgent = 'MedianAndroid Android'; gaid = '99999999-2222-4333-8444-555555555555';
    controlled.setUser(id); controlled.setPlacement(id, 'home'); await settle();
    if (controlled.getDiagnostics().device === 'pending') await new Promise<void>(resolve => {
      const off = controlled.subscribeDiagnostics(value => { if (value.device !== 'pending') { off(); resolve(); } });
    });
    assert.equal(controlled.getDiagnostics().device, 'unregistered-device');
    assert.equal(controlled.getHouseAds().bannerUser, id); assert.equal(controlled.getHouseAds().nativeBannerUser, null);
    assert.equal(calls.filter(call => call === 'enable').length, 1); assert.equal(calls.filter(call => call === 'interstitial').length, 1);
    assert.ok(!calls.includes('tracking'), 'Android-only rollout never starts iOS ATT');
    controlled.setUser(null); assert.equal(controlled.getHouseAds().bannerUser, null); assert.equal(controlled.getHouseAds().interstitialUser, null);
  } finally {
    controlled.stop(); trusted.clearTrustedMembership();
    for (const [name, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
  }
});

async function initializationFixture() {
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  const calls: string[] = [];
  const state = { height: 300, overlay: false, editing: false, layout: true, view: 'home', region: 'US' as 'US' | 'unknown', now: 1_000_000 };
  const host = Object.assign(new EventTarget(), {
    navigator: { userAgent: 'MedianAndroid Android' }, get innerHeight() { return state.height; },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto' }),
  });
  Object.defineProperty(host, 'innerHeight', { get: () => state.height });
  const page = Object.assign(new EventTarget(), {
    visibilityState: 'visible', querySelector: (selector: string) => selector === '[data-native-banner-layout]' ? state.layout ? {} : null :
      selector === '[data-house-ad-page]' ? { getAttribute: () => state.view } : null,
    querySelectorAll: () => state.overlay ? [{ closest: () => null, getClientRects: () => [{}] }] : [],
    activeElement: { matches: () => state.editing },
  });
  const bridge = { banner: { enable: () => calls.push('enable'), disable: () => calls.push('disable') },
    request: { consent: async () => { calls.push('consent'); return { result: false }; } },
    showInterstitialIfReady: () => calls.push('interstitial') };
  const deviceHost = { deviceInfo: async () => { calls.push('device'); return { platform: 'android', appId: 'app.onlyfast', gaid: testAdvertisingId }; } };
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(testAdvertisingId))), b => b.toString(16).padStart(2, '0')).join('');
  const gate = new native.NativeAdTestDevice({ android: [hash], ios: [] });
  const storage = new Map<string, string>();
  const controller = new native.NativeAdsController({
    mode: () => 'android-test', enabled: uid => adsMode.nativeAdsAccountEnabled('android-test', uid, id, 'android'),
    eligible: uid => trusted.getTrustedAdvertisingMembership(uid, Date.now(), false)?.membership_tier === 'rookie' && ads.shouldShowAds({ id: uid }),
    userAgent: () => host.navigator.userAgent, bridge: () => bridge,
    adRegion: () => state.region,
    deviceAllowed: platform => gate.allowed(platform, deviceHost), deviceStatus: () => gate.getStatus(),
    prepareDevice: (platform, changed) => gate.prepare(platform, deviceHost, changed), resetDevice: () => gate.reset(),
    bannerSafe: () => bannerSafety.nativeBannerIsSafe(host as unknown as Window, page as unknown as Document),
    bannerBlocker: () => bannerSafety.nativeBannerBlocker(host as unknown as Window, page as unknown as Document),
    consentScreenBlocker: () => bannerSafety.nativeConsentScreenBlocker(host as unknown as Window, page as unknown as Document),
    screenDiagnostics: () => bannerSafety.nativeScreenDiagnostics(host as unknown as Window, page as unknown as Document),
    storage: () => ({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value); } }), now: () => state.now,
  });
  const ready = async () => {
    await new Promise<void>(resolve => setImmediate(resolve));
    if (gate.getStatus() === 'matched') return;
    await new Promise<void>((resolve, reject) => {
      let off = () => {};
      const timer = setTimeout(() => { off(); reject(Error('Device verification did not complete')); }, 2000);
      off = controller.subscribeDiagnostics(value => {
        if (value.device === 'matched') { clearTimeout(timer); off(); resolve(); }
      });
    });
  };
  return { id, calls, state, host, page, controller, gate, ready };
}

test('authorized launch initializes UMP and the real device gate without banner geometry; both formats retain their safety and cooldown', async () => {
  const f = await initializationFixture();
  const stages = new Set<string>();
  const off = f.controller.subscribeDiagnostics(value => { stages.add(value.consentInitialization); stages.add(value.deviceInitialization); });
  try {
    trusted.setTrustedAuthorization(f.id, null, {});
    f.controller.setUser(f.id); f.controller.setForeground(true); f.controller.setRouteSupported(true); f.controller.setPlacement(f.id, 'home');
    await f.ready();
    for (const stage of ['not-started', 'consent-pending', 'authorization-pending', 'consent-completed', 'authorized']) assert.ok(stages.has(stage), stage);
    assert.deepEqual(f.calls.filter(c => c !== 'disable'), ['consent', 'device']);
    assert.equal(f.controller.getDiagnostics().consentInitialization, 'consent-completed');
    assert.equal(f.controller.getDiagnostics().deviceInitialization, 'authorized');
    assert.ok(f.controller.getDiagnostics().bannerBlockers.includes('banner-viewport-too-small'));
    assert.ok(!f.calls.includes('enable'), 'small banner space does not authorize a banner');
    f.controller.setPlacement(f.id, 'setup');
    assert.equal(f.controller.completeManualSave(f.controller.beginManualSave(f.id), { persisted: true, queued: false, editing: false }), 'requested');
    f.state.height = 800; f.controller.refresh();
    assert.equal(f.calls.filter(c => c === 'enable').length, 1);
    assert.equal(f.controller.getHouseAds().nativeBannerUser, f.id); assert.equal(f.controller.getHouseAds().bannerUser, null);
    assert.equal(f.controller.completeSetupAssistDismissal(f.controller.beginSetupAssistDismissal(f.id)), 'suppressed');
    assert.equal(f.controller.getDiagnostics().lastInterstitialSuppression, 'cooldown');
    assert.equal(f.controller.getDiagnostics().interstitialCooldownRemainingMs, 600_000);
    assert.equal(f.controller.getDiagnostics().adDisplayed, 'unknown');
    assert.equal(f.controller.getDiagnostics().nativeRequestState, 'native-request-dispatched');
  } finally { off(); f.controller.stop(); trusted.clearTrustedMembership(); }
});

test('startup membership arrival, Settings closure and native resume retry prerequisites without repeatedly requesting consent', async () => {
  const f = await initializationFixture();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: f.host });
  let authChanged = (_id: string | null) => {};
  let stop = () => {};
  try {
    trusted.clearTrustedMembership(); f.state.height = 800; f.state.overlay = true;
    stop = native.watchNativeAds(f.controller, { session: async () => f.id, onAuthChange: listener => { authChanged = listener; return () => {}; } }, f.host, f.page);
    f.controller.setRouteSupported(true); f.controller.setPlacement(f.id, 'home');
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('membership-not-verified-rookie'));
    const closeSettings = f.controller.suspend();
    trusted.setTrustedAuthorization(f.id, null, {}); // Real membership-updated listener, not a manual refresh.
    assert.equal(f.controller.getDiagnostics().deviceInitialization, 'waiting-for-prerequisites');
    assert.ok(f.controller.getDiagnostics().deviceWaitingFor.includes('native-consent-idle'));
    assert.ok(!f.calls.includes('consent') && !f.calls.includes('device'));
    closeSettings(); // React can release the suspension before removing its dialog.
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('visible-overlay-or-scan'));
    f.state.overlay = false; f.controller.refresh(); // The installed DOM safety observer refreshes after dialog removal.
    await f.ready(); assert.ok(f.calls.includes('enable'));
    assert.equal(f.calls.filter(c => c === 'consent').length, 1);
    f.page.visibilityState = 'hidden'; f.page.dispatchEvent(new Event('visibilitychange'));
    assert.equal(f.gate.getStatus(), 'idle');
    f.page.visibilityState = 'visible'; f.page.dispatchEvent(new Event('visibilitychange'));
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('membership-not-verified-rookie'));
    trusted.setTrustedAuthorization(f.id, null, {}); await f.ready();
    assert.equal(f.calls.filter(c => c === 'consent').length, 1, 'resume rechecks the device without another consent form');
    assert.equal(f.calls.filter(c => c === 'device').length, 2);
    authChanged('another-rookie'); trusted.setTrustedAuthorization('another-rookie', null, {});
    f.controller.setPlacement('another-rookie', 'home');
    assert.equal(f.controller.getDiagnostics().enabled, false);
    assert.equal(f.controller.getDiagnostics().consent, 'idle');
    assert.equal(f.controller.getDiagnostics().device, 'idle');
    assert.equal(f.calls.filter(c => c === 'consent').length, 1);
    assert.equal(f.controller.getHouseAds().bannerUser, 'another-rookie');
  } finally { stop(); trusted.clearTrustedMembership(); if (before) Object.defineProperty(globalThis, 'window', before); else Reflect.deleteProperty(globalThis, 'window'); }
});

test('initialization reports exact layout, editing, region and device failures instead of treating idle as rejection', async () => {
  const f = await initializationFixture();
  try {
    trusted.setTrustedAuthorization(f.id, null, {}); f.state.layout = false;
    f.controller.setUser(f.id); f.controller.setForeground(true); f.controller.setRouteSupported(true); f.controller.setPlacement(f.id, 'home');
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('authenticated-layout-unavailable'));
    f.state.layout = true; f.state.editing = true; f.controller.refresh();
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('editing-input-focused'));
    f.state.editing = false; f.state.region = 'unknown'; f.controller.refresh();
    assert.ok(f.controller.getDiagnostics().initializationBlockers.includes('ad-region-unknown'));
    const release = f.controller.suspend();
    assert.deepEqual(f.controller.getDiagnostics().lastScreenInitializationBlockers, ['ad-region-unknown']);
    assert.ok(!f.calls.includes('consent') && !f.calls.includes('device'));
    f.state.region = 'US'; release(); await f.ready();
    assert.ok(f.calls.includes('consent') && f.calls.includes('device'));
    assert.equal(f.controller.getDiagnostics().consentRequestCompleted, true);
    // An actual unregistered response must fail, never become an approved phone session.
    f.gate.reset();
    f.gate.prepare('android', { deviceInfo: async () => ({ platform: 'android', appId: 'app.onlyfast' }) }, () => {});
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.gate.getStatus(), 'phone-session-authorization-required');
    assert.equal(f.controller.getDiagnostics().deviceInitialization, 'authorization-failed');
    assert.equal(f.controller.getDiagnostics().deviceAllowed, false);
  } finally { f.controller.stop(); trusted.clearTrustedMembership(); }
});

test('missed keyboard hide across Home/Saved and Settings recovers from native info before consent, device verification and requests', async () => {
  const f = await initializationFixture();
  const frames = new Map<number, FrameRequestCallback>(); let nextFrame = 0; let mutate!: () => void;
  const reads: ((value: unknown) => void)[] = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'MutationObserver');
  Object.defineProperty(globalThis, 'MutationObserver', { configurable: true, value: class {
    constructor(callback: () => void) { mutate = callback; } observe() {} disconnect() {}
  } });
  Object.assign(f.page, { documentElement: {} });
  Object.assign(f.host, {
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: (key: number) => { frames.delete(key); },
    median: { keyboard: { listen() {}, info: () => new Promise(resolve => reads.push(resolve)) } },
  });
  const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)); };
  const settle = async () => { await Promise.resolve(); await Promise.resolve(); flush(); };
  let stop = () => {};
  try {
    f.state.height = 800; f.state.editing = true; trusted.setTrustedAuthorization(f.id, null, {});
    f.controller.setUser(f.id); f.controller.setForeground(true); f.controller.setRouteSupported(true); f.controller.setPlacement(f.id, 'home');
    stop = bannerSafety.watchNativeBannerSafety(f.controller, f.host as unknown as Window, f.page as unknown as Document);
    flush(); reads[0]({ visible: true }); await settle();
    f.state.editing = false; f.state.view = 'saved'; f.controller.setPlacement(f.id, 'saved');
    assert.equal(f.controller.getDiagnostics().consent, 'idle');
    assert.deepEqual(f.controller.getDiagnostics().lastScreenObservation?.blockers, ['native-keyboard-visible']);
    const closeSettings = f.controller.suspend('settings'); f.state.overlay = true; mutate(); flush();
    const before = f.controller.getDiagnostics().beforeSettingsObservation;
    assert.equal(before?.placement, 'saved'); assert.deepEqual(before?.blockers, ['native-keyboard-visible']);
    assert.equal(f.controller.getDiagnostics().currentScreen?.blocker, 'visible-overlay-or-scan');
    reads[1]({ visible: false }); await settle();
    assert.equal(f.controller.getDiagnostics().currentScreen?.staleKeyboardVisibilityCorrected, true);
    assert.deepEqual(f.controller.getDiagnostics().beforeSettingsObservation, before, 'Settings polling cannot overwrite the underlying snapshot');
    assert.ok(!f.calls.includes('consent'), 'native hidden does not permit initialization through Settings');
    f.state.overlay = false; closeSettings(); mutate(); flush();
    await f.ready();
    assert.deepEqual(f.calls.filter(call => call !== 'disable'), ['consent', 'device', 'enable']);
    assert.equal(f.controller.getDiagnostics().device, 'matched');
    assert.equal(f.controller.getDiagnostics().consentInitialization, 'consent-completed');
    f.controller.setPlacement(f.id, 'setup');
    assert.equal(f.controller.completeManualSave(f.controller.beginManualSave(f.id), { persisted: true, queued: false, editing: false }), 'requested');
    assert.equal(f.controller.getDiagnostics().interstitialCooldownRemainingMs, 600_000);
    assert.equal(f.controller.getDiagnostics().adDisplayed, 'unknown');
    assert.equal(f.controller.getHouseAds().bannerUser, null);
  } finally { stop(); f.controller.stop(); trusted.clearTrustedMembership(); if (previous) Object.defineProperty(globalThis, 'MutationObserver', previous); else Reflect.deleteProperty(globalThis, 'MutationObserver'); }
});

test('live production advertising never exposes tester diagnostic controls', () => {
  let mode: 'off' | 'test' | 'production' = 'production';
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  const controller = new native.NativeAdsController({
    nativeAdPermission: () => 'allowed',
    adRegion: () => 'US',
    mode: () => mode, enabled: () => false, eligible: () => false,
    userAgent: () => 'MedianAndroid/1.0', bridge: () => undefined,
    storage: () => ({ getItem: () => null, setItem() {} }), now: () => 0,
  });
  controller.setUser(id);
  assert.equal(controller.canViewDiagnostics(id), false);
  mode = 'off';
  assert.equal(controller.canViewDiagnostics(id), false);
  mode = 'test';
  assert.equal(controller.canViewDiagnostics(id), true);
  controller.stop();
});

test('DEV commands exercise each format independently but cannot bypass native/privacy/device/membership guards or the shared cooldown', async () => {
  const dev = loadModule<typeof native>('../src/lib/nativeAds.ts', {
    './ads': ads, './nativeEnvironment': environment, './trustedMembership': trusted, './supabase': { supabase: {} },
    './nativeBannerSafety': bannerSafety, './nativeAdsMode': adsMode,
  }, { DEV: true });
  let eligible = true; let device = false; let mode: 'test' | 'production' = 'test';
  let now = 1_000_000; let safe = true; const calls: string[] = []; const storage = new Map<string, string>();
  const bridge = { banner: { enable: () => calls.push('enable'), disable: () => calls.push('disable') },
    request: { consent: async () => ({ result: false }) }, showInterstitialIfReady: () => calls.push('interstitial') };
  const controller = new dev.NativeAdsController({
    enabled: id => id === 'tester', mode: () => mode, eligible: () => eligible, bannerSafe: () => safe,
    userAgent: () => 'MedianAndroid Android', bridge: () => bridge, deviceAllowed: () => device,
    deviceStatus: () => device ? 'matched' : 'unregistered-device', now: () => now,
    storage: () => ({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value); } }),
  });
  try {
    controller.setUser('tester'); controller.setForeground(true); controller.setRouteSupported(true); controller.setPlacement('tester', 'setup');
    await controller.requestConsent();
    assert.equal(controller.getDiagnostics().advertisingPermission, 'unknown', 'false/true completion booleans are never personalized permission');
    assert.equal(controller.runDevelopmentTest('banner').result, 'unchanged');
    assert.equal(controller.runDevelopmentTest('interstitial').result, 'suppressed'); assert.ok(!calls.includes('interstitial'));
    device = true; assert.equal(controller.runDevelopmentTest('banner').result, 'requested');
    assert.equal(controller.getHouseAds().bannerUser, null); assert.equal(controller.getHouseAds().nativeBannerUser, 'tester');
    controller.runDevelopmentTest('banner'); assert.equal(calls.filter(call => call === 'enable').length, 1);
    controller.runDevelopmentTest('hide-banner'); assert.equal(calls.at(-1), 'disable');
    assert.equal(controller.getHouseAds().bannerUser, 'tester');
    controller.runDevelopmentTest('automatic'); assert.equal(calls.at(-1), 'enable');
    safe = false; assert.equal(controller.runDevelopmentTest('interstitial').reason, 'banner-space-or-input-unsafe'); safe = true;
    const resume = controller.suspend(); assert.equal(controller.runDevelopmentTest('interstitial').result, 'suppressed'); resume();
    assert.equal(controller.runDevelopmentTest('interstitial').result, 'requested');
    assert.equal(controller.getDiagnostics().adDisplayed, 'unknown');
    assert.equal(controller.completeManualSave(controller.beginManualSave('tester'), { persisted: true, queued: false, editing: false }), 'suppressed');
    assert.equal(controller.getDiagnostics().lastInterstitialSuppression, 'cooldown');
    assert.equal(controller.runDevelopmentTest('interstitial').result, 'suppressed');
    now += 600_000;
    assert.equal(controller.completeSetupAssistDismissal(controller.beginSetupAssistDismissal('tester')), 'requested');
    assert.equal(controller.runDevelopmentTest('interstitial').reason, 'cooldown');
    eligible = false; controller.refresh(); assert.equal(calls.at(-1), 'disable');
    assert.equal(controller.runDevelopmentTest('banner').result, 'unchanged');
    assert.equal(controller.runDevelopmentTest('interstitial').result, 'suppressed');
    mode = 'production'; assert.equal(controller.runDevelopmentTest('banner').reason, 'development-test-mode-required');
    controller.setUser(null); assert.equal(controller.getHouseAds().bannerUser, null);
  } finally { controller.stop(); }
  const f = await fixture();
  assert.equal(f.controller.runDevelopmentTest('interstitial').reason, 'development-test-mode-required');
  assert.ok(!f.calls.includes('interstitial'), 'production-compiled controller cannot run DEV trigger'); f.controller.stop();
});

test('browsers retain house banners and native mode removes both house banner selection and selection on logout', async () => {
  const f = await fixture(undefined, false, { ua: 'Chrome' });
  assert.equal(f.controller.getHouseAds().bannerUser, 'a'); assert.equal(f.controller.getHouseAds().nativeBannerUser, null);
  f.state.ua = 'MedianAndroid Android'; await f.controller.requestConsent(); f.controller.refresh();
  assert.equal(f.controller.getHouseAds().bannerUser, null); assert.equal(f.controller.getHouseAds().nativeBannerUser, 'a');
  f.controller.setUser(null); assert.equal(f.controller.getHouseAds().bannerUser, null); assert.equal(f.controller.getHouseAds().nativeBannerUser, null);
  assert.equal(f.calls.at(-1), 'disable'); f.controller.stop();
});

test('a failed native banner disable cannot stack a house banner while native visibility is uncertain', async () => {
  const f = await fixture();
  const disable = f.bridge.banner.disable;
  f.bridge.banner.disable = () => { throw Error('Native transport failed'); };
  f.state.device = false; f.controller.refresh();
  assert.equal(f.controller.getHouseAds().bannerUser, null);
  assert.equal(f.controller.getHouseAds().nativeBannerUser, 'a');
  assert.ok(f.controller.getDiagnostics().bannerBlockers.includes('native-banner-disable-unconfirmed'));
  f.bridge.banner.disable = disable; f.controller.refresh();
  assert.equal(f.controller.getHouseAds().bannerUser, 'a'); assert.equal(f.controller.getHouseAds().nativeBannerUser, null);
  f.controller.stop();
});

test('Settings diagnostics notify live consent/device/placement gates and unsubscribe without changing ad policy', async () => {
  const f = await fixture(new Map(), false, { completeConsent: false });
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  f.controller.setUser(id); f.controller.setPlacement(id, 'home');
  assert.equal(f.controller.canViewDiagnostics(id), true);
  assert.equal(f.controller.canViewDiagnostics('another-user'), false);
  const values: ReturnType<typeof f.controller.getDiagnostics>[] = [];
  const unsubscribe = f.controller.subscribeDiagnostics(value => values.push(value));
  const unlistenBroken = f.controller.subscribeDiagnostics(() => {});
  let finish!: (value: unknown) => void;
  f.bridge.request = { consent: () => new Promise(resolve => { finish = resolve; }) };
  const pending = f.controller.requestConsent();
  assert.equal(values.at(-1)?.consent, 'pending');
  assert.ok(values.at(-1)?.bannerBlockers.includes('native-consent-pending'));
  finish({ success: true }); await pending;
  assert.equal(values.at(-1)?.consentRequestCompleted, true);
  assert.equal(values.at(-1)?.adDisplayed, 'unknown');
  const resume = f.controller.suspend();
  assert.ok(values.at(-1)?.bannerBlockers.includes('overlay-open'));
  assert.equal(values.at(-1)?.bannerCommandDispatched, true, 'dispatch history survives a Settings suspension');
  resume();
  f.state.eligible = false; f.controller.refresh();
  assert.ok(values.at(-1)?.bannerBlockers.includes('membership-not-verified-rookie'));
  f.controller.setUser('another-user');
  assert.equal(values.at(-1)?.rolloutAccount, false);
  assert.equal(f.controller.canViewDiagnostics(id), false);
  assert.equal(values.at(-1)?.bannerCommandDispatched, false);
  const count = values.length; unsubscribe(); unlistenBroken(); f.controller.refresh();
  assert.equal(values.length, count);
  assert.ok(!JSON.stringify(values).includes('success'), 'native consent payloads are never included');
});

test('house replacement requires the visually confirmed Android session and an active allowed banner, not dispatch history', async () => {
  const f = await fixture(undefined, false, { rollout: true });
  const id = native.NATIVE_ADS_ROLLOUT_USER_ID;
  let deviceStatus = 'matched';
  const controller = new native.NativeAdsController({
    nativeAdPermission: () => 'allowed',
    adRegion: () => 'US',
    enabled: uid => f.state.enabled && native.nativeAdsRolloutEnabled('true', uid),
    eligible: () => f.state.eligible, userAgent: () => f.state.ua, bridge: () => f.host.bridge,
    deviceAllowed: () => f.state.device, deviceStatus: () => deviceStatus,
    now: Date.now, storage: () => ({ getItem: () => null, setItem: () => {} }),
  });
  controller.setUser(id); controller.setForeground(true); controller.setRouteSupported(true);
  controller.setPlacement(id, 'home'); await controller.requestConsent();
  assert.equal(controller.getDiagnostics().bannerCommandDispatched, true);
  assert.equal(controller.usesConfirmedNativeBannerExperience(id), false); // Dispatch/GAID match alone never suppress tiles.
  deviceStatus = 'registered-phone-session'; controller.refresh();
  for (const placement of ['home', 'schedule', 'saved']) {
    controller.setPlacement(id, placement);
    assert.equal(controller.usesConfirmedNativeBannerExperience(id), true);
  }
  assert.equal(controller.usesConfirmedNativeBannerExperience('other-rookie'), false);
  const resume = controller.suspend();
  assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  resume(); assert.equal(controller.usesConfirmedNativeBannerExperience(id), true);
  for (const key of ['enabled', 'eligible', 'device'] as const) {
    f.state[key] = false; controller.refresh();
    assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
    f.state[key] = true; controller.refresh();
  }
  controller.setPlacement(id, 'timing'); assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  controller.setPlacement(id, 'home');
  controller.setForeground(false); assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  controller.setForeground(true);
  f.host.bridge = undefined; controller.refresh(); assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  f.host.bridge = f.bridge; controller.refresh();
  f.state.ua = 'MedianIOS/1.0'; controller.refresh(); await controller.requestConsent();
  assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  controller.setUser(null); assert.equal(controller.usesConfirmedNativeBannerExperience(id), false);
  controller.stop();
});
