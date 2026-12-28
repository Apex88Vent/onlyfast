import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  januaryOffering, launchAt, launchProducts, legacyOffering, LaunchFailure, runJanuaryActivation,
  verifyLaunchStoreProduct, type LaunchNotice, type LaunchPhase, type StoreState,
} from '../supabase/functions/_shared/billing2027-launch.ts';

function rehearsal() {
  let phase: LaunchPhase = 'pending';
  let offering: string = legacyOffering;
  let leased = false;
  let previousFailure = false;
  let canPurchase = false;
  let canRestore = true;
  let legacyAccess = true;
  let writes = 0;
  let failure: string | undefined;
  let notifyFailure = false;
  let lostOfferingReply = false;
  let badReadback = false;
  let holdVerification: Promise<void> | undefined;
  const calls: string[] = [];
  const alert: LaunchNotice[] = [];
  const run = (now = Date.now(), mode: 'preflight' | 'scheduled' = 'scheduled') => runJanuaryActivation({
    acquire: async () => {
      calls.push('acquire');
      if (leased) return null;
      leased = true;
      return { token: 'lease', phase, previousFailure, serverNow: new Date(now).toISOString() };
    },
    change: async (step, token) => {
      assert.equal(token, 'lease');
      assert(leased);
      calls.push(step);
      if (step === 'begin') phase = 'cutover';
      if (step === 'activate') {
        assert.equal(offering, januaryOffering);
        phase = 'live';
        canPurchase = true;
      }
      if (step === 'hold') {
        canPurchase = false;
        previousFailure = true;
        if (phase === 'live') phase = 'held';
      }
      if (step === 'complete') leased = false;
      canRestore &&= true;
      legacyAccess &&= true;
    },
    verify: async () => {
      calls.push('verify');
      if (holdVerification) await holdVerification;
      if (failure) throw new LaunchFailure(failure);
      return { legacyAccess, canRestore };
    },
    verifyActivation: async () => {
      if (badReadback) throw new LaunchFailure('ACTIVATION_READBACK_FAILED');
      assert(canPurchase);
      return { phase };
    },
    getOffering: async () => offering,
    setJanuaryOffering: async () => {
      assert.equal(phase, 'cutover');
      assert.equal(canPurchase, false);
      writes++;
      offering = januaryOffering;
      if (lostOfferingReply) throw new LaunchFailure('REVENUECAT_TIMEOUT');
    },
    notify: async event => {
      alert.push(event);
      if (notifyFailure) throw new Error('mail temporarily unavailable');
    },
    log: code => calls.push(code),
  }, mode === 'preflight' ? 'preflight' : 'scheduled', now);
  return {
    run, calls, alert,
    fail: (code?: string) => { failure = code; },
    waitOnVerification: (barrier: Promise<void>) => { holdVerification = barrier; },
    loseOfferingReply: () => { lostOfferingReply = true; },
    breakReadback: () => { badReadback = true; },
    breakMail: () => { notifyFailure = true; },
    state: () => ({ offering, writes, phase, canPurchase, canRestore, legacyAccess }),
  };
}

test('Pacific midnight is 08:00 UTC and preflight makes no release writes', async () => {
  assert.equal(new Date(launchAt).toISOString(), '2027-01-01T08:00:00.000Z');
  const local = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
    hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  }).formatToParts(launchAt);
  assert.deepEqual(local.filter(item => item.type !== 'literal').map(item => item.value), ['2027','01','01','00','00']);
  const h = rehearsal();
  assert.deepEqual(await h.run(Date.parse('2026-12-28T08:00:00Z')-1), { status: 'too-early' });
  assert.deepEqual(h.calls, []);
  assert.deepEqual(await h.run(Date.now(), 'preflight'), { status: 'preflight' });
  assert.deepEqual(h.calls, ['verify']);
  assert.equal(h.state().offering, legacyOffering);
  assert.deepEqual(h.alert, ['preflight']);
});

test('a verified cutover opens checkout once and repeated execution makes no write', async () => {
  const h = rehearsal();
  assert.deepEqual(await h.run(), { status: 'activated' });
  assert.deepEqual(h.calls, ['acquire', 'verify', 'begin', 'activate', 'complete']);
  assert.equal(h.state().canPurchase, true);
  assert.deepEqual(await h.run(), { status: 'healthy' });
  assert.equal(h.state().writes, 1);
  assert.deepEqual(h.alert, ['activated']);
});

test('delayed store products or failed billing leave legacy access and restore available', async () => {
  for (const code of ['PLAY_BASE_PLAN_UNAVAILABLE', 'RECEIPT_PROBE_APPLE_FAILED', 'FINAL_ROOKIE_CAPTURE_UNCONFIRMED']) {
    const h = rehearsal();
    h.fail(code);
    assert.deepEqual(await h.run(), { status: 'failed', code });
    assert.deepEqual(h.state(), { offering: legacyOffering, writes: 0, phase: 'pending',
      canPurchase: false, canRestore: true, legacyAccess: true });
    h.fail();
    assert.deepEqual(await h.run(), { status: 'activated' });
    assert.deepEqual(h.alert, ['failed', 'recovered']);
  }
});

test('a timed-out offering update is resumed by readback, without a second write', async () => {
  const h = rehearsal();
  h.loseOfferingReply();
  assert.deepEqual(await h.run(), { status: 'failed', code: 'REVENUECAT_TIMEOUT' });
  assert.equal(h.state().canPurchase, false);
  assert.equal(h.state().phase, 'cutover');
  assert.deepEqual(await h.run(), { status: 'activated' });
  assert.equal(h.state().writes, 1);
  assert.deepEqual(h.alert, ['failed', 'recovered']);
});

test('an overlapping invocation cannot acquire the worker lease', async () => {
  const h = rehearsal();
  const gate = Promise.withResolvers<void>();
  h.waitOnVerification(gate.promise);
  const first = h.run();
  assert.deepEqual(await h.run(), { status: 'busy' });
  gate.resolve();
  assert.deepEqual(await first, { status: 'activated' });
  assert.equal(h.state().writes, 1);
});

test('an automatic hold after launch keeps restoration and never reopens checkout on a retry', async () => {
  const h = rehearsal();
  await h.run();
  h.fail('PRODUCTION_RECEIPT_ROUTE_PLAY');
  await h.run();
  assert.deepEqual(h.state(), { offering: januaryOffering, writes: 1, phase: 'held',
    canPurchase: false, canRestore: true, legacyAccess: true });
  h.fail();
  assert.deepEqual(await h.run(), { status: 'held' });
  assert.deepEqual(h.alert, ['activated', 'purchase-hold']);
});

test('an activation readback failure holds checkout even when the activation transaction committed', async () => {
  const h = rehearsal();
  h.breakReadback();
  assert.deepEqual(await h.run(), { status: 'failed', code: 'ACTIVATION_READBACK_FAILED' });
  assert.equal(h.state().phase, 'held');
  assert.equal(h.state().canPurchase, false);
  assert.equal(h.state().canRestore, true);
});

test('email transport failure cannot stop a verified activation or reopen a billing hold', async () => {
  const h = rehearsal();
  h.breakMail();
  assert.deepEqual(await h.run(), { status: 'activated' });
  assert.equal(h.state().canPurchase, true);
  assert(h.calls.includes('NOTIFICATION_FAILED_ACTIVATED'));
  h.fail('STORE_UNAVAILABLE');
  assert.deepEqual(await h.run(), { status: 'failed', code: 'STORE_UNAVAILABLE' });
  assert.equal(h.state().canPurchase, false);
  assert(h.calls.includes('NOTIFICATION_FAILED_PURCHASE-HOLD'));
});

test('live store checks reject unavailable products, wrong prices, wrong terms and stale results', () => {
  const plan = launchProducts[2];
  const state: StoreState = {
    store: 'play_store',
    store_fetched_at: new Date(launchAt).toISOString(),
    store_status: { status: 'ok' },
    common: { availability: { territories: { US: true } },
      pricing: { territory_prices: { US: { amount_micros: 60000000, currency: 'USD' } } } },
    store_state: { base_plans: { annual: {
      state: 'ACTIVE', auto_renewing_base_plan_type: { billing_period_duration: 'P1Y' },
      regional_configs: { US: { new_subscriber_availability: true } },
      offers: { pro14day2027: { state: 'ACTIVE', phases: [{
        duration: 'P14D', recurrence_count: 1, regional_configs: { US: { free: true } },
      }] } },
    } } },
  };
  const verify = (candidate: StoreState, now = launchAt) => verifyLaunchStoreProduct(candidate, plan, 'play_store', now, plan.android);
  verify(state);
  assert.throws(() => verify(state, launchAt + 300_000), /STORE_STATE_UNAVAILABLE/);
  const draft = structuredClone(state);
  draft.store_state.base_plans!.annual.state = 'DRAFT';
  assert.throws(() => verify(draft), /PLAY_BASE_PLAN_UNAVAILABLE/);
  const wrongPrice = structuredClone(state);
  wrongPrice.common.pricing!.territory_prices!.US.amount_micros = 7990000;
  assert.throws(() => verify(wrongPrice), /STORE_AVAILABILITY_OR_PRICE/);
  const wrongTrial = structuredClone(state);
  wrongTrial.store_state.base_plans!.annual.offers!.pro14day2027.phases![0].duration = 'P7D';
  assert.throws(() => verify(wrongTrial), /PLAY_INTRO_OFFER_MISMATCH/);
});

