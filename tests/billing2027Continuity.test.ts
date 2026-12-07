import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { asRole } from './helpers/archive2027.mjs';
import { billingClock, billingDatabase, billingRpc } from './helpers/billing2027.mjs';

const apple = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const play = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const stripe = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const trial = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const newcomer = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const promo = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const prelaunchRestart = '99999999-9999-4999-8999-999999999999';
const newApple = '88888888-8888-4888-8888-888888888888';
const launch = '2027-01-01T08:00:00Z';
const purchase = '2026-12-14T19:00:00Z';
const periodEnd = '2027-01-14T19:00:00Z';
const phase3e = '../supabase/testing-2027/20261117235314_onlyfast_2027_phase3e_sandbox_billing_testing.sql';
const continuity = '../supabase/testing-2027/phase3f-pro-continuity.sql';

const line = (registry_id: string, provider_key: string, price_amount: number | null, values = {}) => ({
  registry_id, provider_key, lineage_id: provider_key + ':original', transaction_id: provider_key + ':transaction',
  status: 'active', started_at: purchase, period_started_at: purchase, expires_at: periodEnd,
  trial_ends_at: null, will_renew: true, price_amount, price_unit: 'major', currency: 'USD', ...values,
});

test('Phase 3F sandbox verifies subscription continuity across December, renewals, restoration, retries and actual lapse', async () => {
  const db = await billingDatabase();
  let event = 0;
  const rpc = (name: string, args: unknown[] = []) => billingRpc(db, name, args);
  const apply = async (uid: string, provider: 'stripe' | 'revenuecat', time: string, ...subscriptions: ReturnType<typeof line>[]) => {
    await asRole(db, 'postgres');
    await billingClock(db, time);
    await asRole(db, 'service_role');
    return rpc('billing2027_apply_snapshot', [uid, { provider, environment: 'sandbox', observed_at: time, subscriptions }, 'fixture-' + ++event, 'FIXTURE']);
  };
  const status = async (uid: string) => {
    await asRole(db, 'authenticated', uid);
    return rpc('get_onlyfast_2027_billing_status');
  };
  try {
    for (const sql of [phase3e, continuity]) {
      await db.exec(await readFile(new URL(sql, import.meta.url), 'utf8'));
    }
    await db.query('insert into auth.users(id) select unnest($1::uuid[])', [[apple, play, stripe, trial, newcomer, promo, prelaunchRestart, newApple]]);
    await db.query('update auth.users set raw_app_meta_data=$2::jsonb where id=$1',
      [promo, { promo_access_level: 'pro', promo_access_expires_at: '2027-02-01T00:00:00Z' }]);
    await db.exec(`insert into onlyfast_private.billing2027_products
      (id,provider,environment,app_id,store,product_id,interval,tier,legacy,enabled,duration_verified)
      values('stripe_existing','stripe','sandbox','acct_fixture','stripe','price_fixture','month','pro',true,true,true)`);

    const legacyApple = line('apple_pro_sandbox', 'app_store:legacy', 5);
    const legacyPlay = line('play_pro_sandbox', 'play_store:legacy', 4.99);
    const legacyStripe = line('stripe_existing', 'sub_existing', 500, { price_unit: 'minor' });
    await apply(apple, 'revenuecat', '2026-12-31T23:00:00Z', legacyApple);
    await apply(stripe, 'stripe', '2026-12-31T23:00:00Z', legacyStripe);
    assert.equal((await status(stripe)).grandfathered, false);

    await apply(apple, 'revenuecat', launch, { ...legacyApple, will_renew: false, lineage_id: null, price_amount: null });
    let state = await status(apple);
    assert.equal(state.tier, 'pro');
    assert.equal(state.grandfathered, true);
    assert.equal(state.protection_ends_at, null);
    assert.equal(state.will_renew, false);
    assert.equal((await rpc('get_track_trace_permission')).can_record, true);
    assert.ok(!JSON.stringify(state).includes('app_store:legacy'));
    await assert.rejects(db.exec('select * from onlyfast_private.billing2027_protection'), /permission denied/);
    await assert.rejects(rpc('billing2027_apply_snapshot', [apple, {}, 'forged', 'FORGED']), /permission denied/);

    await apply(play, 'revenuecat', '2027-01-02T08:00:00Z', legacyPlay);
    state = await status(play);
    assert.equal(state.tier, 'pro', 'legacy $4.99 product keeps Pro');
    assert.equal(state.grandfathered, true, 'restore of the December period spanning launch');
    assert.equal((await rpc('get_track_trace_permission')).can_record, true);
    await apply(play, 'revenuecat', '2027-01-03T08:00:00Z', legacyPlay,
      line('prod01fa8df53f', 'play_store:overlapping_sportsman', 4.99));
    assert.equal((await status(play)).tier, 'pro', 'an overlapping Sportsman subscription does not supplant verified legacy Pro');
    const playRenewal = { ...legacyPlay, period_started_at: periodEnd, expires_at: '2027-02-14T19:00:00Z' };
    await apply(play, 'revenuecat', '2027-01-14T19:01:00Z', { ...playRenewal, lineage_id: null, price_amount: null });
    state = await status(play);
    assert.equal(state.tier, 'pro', 'server-verified paid features continue before renewal evidence arrives');
    assert.equal(state.grandfathered, false, 'unconfirmed renewal does not advance verified price coverage');
    await apply(play, 'revenuecat', '2027-01-14T19:02:00Z', playRenewal);
    assert.equal((await status(play)).grandfathered, true);

    await apply(newApple, 'revenuecat', '2027-01-02T08:00:00Z',
      line('apple_pro_sandbox', 'app_store:after_cutover', 7.99, { started_at: launch, period_started_at: launch }));
    assert.equal((await status(newApple)).tier, 'pro', 'Apple can use the same SKU for new-price Pro acquisition');
    assert.equal((await status(newApple)).grandfathered, false);

    const formerPlay = line('play_pro_sandbox', 'play_store:restart', 4.99, { expires_at: '2026-12-21T19:00:00Z' });
    await apply(prelaunchRestart, 'revenuecat', '2026-12-20T19:00:00Z', formerPlay);
    await apply(prelaunchRestart, 'revenuecat', '2026-12-22T19:00:00Z', { ...formerPlay, status: 'expired' });
    await apply(prelaunchRestart, 'revenuecat', '2027-01-03T08:00:00Z', {
      ...formerPlay, lineage_id: 'new-prelaunch-receipt', transaction_id: 'new-prelaunch-transaction',
      started_at: '2026-12-29T19:00:00Z', period_started_at: '2026-12-29T19:00:00Z', expires_at: '2027-01-29T19:00:00Z',
    });
    assert.equal((await status(prelaunchRestart)).grandfathered, true, 'verified fresh December purchase can qualify after an earlier lapse');

    await apply(trial, 'revenuecat', '2026-12-31T22:00:00Z',
      line('apple_pro_sandbox', 'app_store:trial', 0, { status: 'trialing', trial_ends_at: periodEnd }));
    await apply(trial, 'revenuecat', '2027-01-15T08:00:00Z',
      line('apple_pro_sandbox', 'app_store:trial', 7.99, { period_started_at: periodEnd, expires_at: '2027-02-14T19:00:00Z' }));
    state = await status(trial);
    assert.equal(state.tier, 'pro');
    assert.equal(state.grandfathered, false, 'later trial conversion does not prove its original regular price');
    assert.equal(state.protection_status, 'candidate');

    await apply(stripe, 'stripe', '2027-01-10T19:00:00Z',
      { ...legacyStripe, status: 'expired', billing_retry: true, expires_at: '2027-02-14T19:00:00Z' });
    state = await status(stripe);
    assert.equal(state.status, 'grace');
    assert.equal(Date.parse(state.expires_at), Date.parse(periodEnd), 'unpaid invoice cannot extend verified paid access');
    assert.equal(state.grandfathered, true);
    await apply(stripe, 'stripe', '2027-01-15T08:00:00Z',
      { ...legacyStripe, status: 'expired', billing_retry: true, period_started_at: periodEnd, expires_at: '2027-02-14T19:00:00Z' });
    assert.equal((await status(stripe)).tier, 'unsubscribed');
    await apply(stripe, 'stripe', '2027-01-15T09:00:00Z',
      { ...legacyStripe, period_started_at: periodEnd, expires_at: '2027-02-14T19:00:00Z' });
    assert.equal((await status(stripe)).grandfathered, true, 'same subscription recovers from retry without a price lapse');

    await apply(apple, 'revenuecat', '2027-01-15T08:00:00Z',
      { ...legacyApple, status: 'grace', expires_at: '2027-01-17T19:00:00Z' });
    assert.equal((await status(apple)).grandfathered, true);
    await apply(apple, 'revenuecat', '2027-01-18T08:00:00Z',
      { ...legacyApple, status: 'expired', expires_at: '2027-01-17T19:00:00Z' });
    assert.equal((await status(apple)).tier, 'unsubscribed');
    await apply(apple, 'revenuecat', '2027-01-19T08:00:00Z',
      { ...legacyApple, lineage_id: 'new-original', period_started_at: '2027-01-19T08:00:00Z', expires_at: '2027-02-19T08:00:00Z' });
    assert.equal((await status(apple)).grandfathered, false, 'resubscribe cannot revive a lapsed price');
    assert.equal((await status(apple)).tier, 'pro', 'current paid access is independent of price protection');

    for (let month = 1; month <= 12; month++) {
      const starts = new Date(Date.UTC(2027, month, 14, 19)).toISOString();
      const ends = new Date(Date.UTC(2027, month + 1, 14, 19)).toISOString();
      await apply(stripe, 'stripe', starts, { ...legacyStripe, period_started_at: starts, expires_at: ends });
    }
    state = await status(stripe);
    assert.equal(state.grandfathered, true);
    assert.equal(state.protection_ends_at, null);
    assert.equal((await rpc('get_track_trace_permission')).can_record, true);
    await apply(stripe, 'stripe', '2028-01-15T08:00:00Z', {
      ...legacyStripe, period_started_at: '2028-01-14T19:00:00Z', expires_at: '2028-02-14T19:00:00Z', price_amount: 799,
    });
    state = await status(stripe);
    assert.equal(state.protection_status, 'review_required');
    assert.equal(state.tier, 'pro', 'a billing discrepancy cannot move a paid Pro to Sportsman');

    const newGoogle = { started_at: launch, period_started_at: launch };
    await apply(newcomer, 'revenuecat', '2027-01-02T08:00:00Z',
      line('prod01fa8df53f', 'play_store:sportsman', 4.99, newGoogle));
    assert.equal((await status(newcomer)).tier, 'sportsman');
    assert.equal((await rpc('get_track_trace_permission')).can_record, false);
    await apply(newcomer, 'revenuecat', '2027-01-03T08:00:00Z',
      line('prodb72565e303', 'play_store:new_pro', 7.99, newGoogle));
    assert.equal((await status(newcomer)).tier, 'pro');
    assert.equal((await status(newcomer)).grandfathered, false);

    await asRole(db, 'postgres');
    await billingClock(db, '2027-01-08T08:00:00Z');
    state = await status(promo);
    assert.equal(state.tier, 'pro');
    assert.equal(state.grandfathered, false, 'a promotional grant is independent of paid price protection');
  } finally {
    await db.close();
  }
});
