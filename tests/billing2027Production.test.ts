import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeBilling2027Handler, PRODUCTION_BILLING_URL } from '../supabase/functions/_shared/billing2027-production.ts';
import { mapRevenueCat2027, mapRevenueCat2027WithAppleOffer, TESTING_BILLING_URL, type RegistryProduct } from '../supabase/functions/_shared/subscription-catalog-2027.ts';
import { matchesTulsaOffer, type AppleOfferPurchase, type AppleOfferVerifier } from '../supabase/functions/_shared/billing2027-apple-offer.ts';

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const sku = 'app.onlyfast.pro.monthly';
const apple = 'app82192c9834';
const appProduct: RegistryProduct = { id: 'apple_pro_production', provider: 'revenuecat', environment: 'production',
  app_id: apple, store: 'app_store', product_id: sku, base_plan: '', interval: 'month', tier: 'pro',
  entitlement: 'OnlyFast Pro', legacy: true, enabled: true, intro_days: 0, duration_verified: true };
const env = {
  SUPABASE_URL: PRODUCTION_BILLING_URL, BILLING_2027_ENVIRONMENT: 'production',
  BILLING2027_PRODUCTION_INGESTION_ENABLED: 'true', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  BILLING2027_PRODUCTION_REVENUECAT_SECRET_API_KEY: 'provider-fixture',
  BILLING2027_PRODUCTION_REVENUECAT_WEBHOOK_AUTHORIZATION: 'Bearer webhook-fixture',
  BILLING2027_PRODUCTION_RECONCILE_AUTHORIZATION: 'Bearer worker-fixture',
};
const day = 86_400_000;
const now = Date.now();
const start = new Date(now - day).toISOString();
const expiration = new Date(now + 29 * day).toISOString();
const profile = (sandbox = false, original = owner) => ({ request_date_ms: now, subscriber: {
  original_app_user_id: original,
  subscriptions: { [sku]: { store: 'app_store', is_sandbox: sandbox, period_type: 'normal', ownership_type: 'PURCHASED',
    store_transaction_id: 'current-charge', purchase_date: start, original_purchase_date: start, expires_date: expiration } },
  entitlements: { 'OnlyFast Pro': { product_identifier: sku, expires_date: expiration } },
} });
const event = { id: 'event-one', type: 'RENEWAL', app_id: apple, product_id: sku, store: 'APP_STORE', environment: 'PRODUCTION',
  app_user_id: owner, original_app_user_id: owner, event_timestamp_ms: now, transaction_id: 'current-charge',
  original_transaction_id: 'original-charge', period_type: 'NORMAL', price_in_purchased_currency: 5, currency: 'USD', is_family_share: false };
const request = (authorization: string, body: object = {}) => new Request('https://function.invalid', {
  method: 'POST', headers: { Authorization: authorization }, body: JSON.stringify(body),
});

function fixture(action: Parameters<typeof nativeBilling2027Handler>[0], settings: Record<string, string> = env,
  subscriber: object = profile(), registry = [appProduct], verifyOffer?: AppleOfferVerifier) {
  const applies: any[] = [];
  const fetched: string[] = [];
  const clients: string[] = [];
  const handler = nativeBilling2027Handler(action, key => settings[key], (url, _, options) => {
    clients.push(url);
    return {
      auth: {
        getUser: async (token: string) => token === 'user-JWT' ? { data: { user: { id: owner } } } : { error: true },
        admin: { getUserById: async (id: string) => id === owner ? { data: { user: { id } } } : { error: { status: 404 } } },
      },
      rpc: async (name: string, args: any) => {
        if (name === 'billing2027_registry') return { data: registry };
        if (name === 'get_onlyfast_2027_billing_status') {
          assert.equal(options.global.headers.Authorization, 'Bearer user-JWT');
          return { data: { user_id: owner, tier: 'pro' } };
        }
        assert.equal(name, 'billing2027_apply_snapshot');
        applies.push(args);
        return { data: 'applied' };
      },
    };
  }, async (input, options) => {
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer provider-fixture');
    fetched.push(String(input));
    return Response.json(subscriber);
  }, undefined, verifyOffer);
  return { handler, applies, fetched, clients };
}

test('production endpoints refuse a different project, environment or ingestion hold before creating a client', async () => {
  for (const overrides of [{ SUPABASE_URL: TESTING_BILLING_URL }, { BILLING_2027_ENVIRONMENT: 'sandbox' },
    { SUPABASE_URL: PRODUCTION_BILLING_URL + '/' }, { BILLING2027_PRODUCTION_INGESTION_ENABLED: 'false' }]) {
    const { handler, clients, fetched } = fixture('sync', { ...env, ...overrides });
    assert.equal((await handler(request('Bearer user-JWT'))).status, 503);
    assert.deepEqual([clients, fetched], [[], []]);
  }
});

test('production sync uses verified Auth and account-scoped status, ignoring client facts', async () => {
  const { handler, applies, fetched } = fixture('sync');
  assert.equal((await handler(request('Bearer invalid'))).status, 401);
  assert.equal((await handler(request('Bearer user-JWT', { user_id: other, tier: 'factory' }))).status, 200);
  assert.equal(applies[0].p_uid, owner);
  assert.equal(applies[0].p_snapshot.subscriptions[0].registry_id, appProduct.id);
  assert.deepEqual(fetched, ['https://api.revenuecat.com/v1/subscribers/' + owner]);
});

test('production webhook validates its credentials, store, event environment, product and account before applying', async () => {
  const { handler, applies, fetched } = fixture('revenuecat-webhook');
  const call = (e: object, authorization = env.BILLING2027_PRODUCTION_REVENUECAT_WEBHOOK_AUTHORIZATION) =>
    handler(request(authorization, { api_version: '1.0', event: { ...event, ...e } }));
  assert.equal((await call({}, env.BILLING2027_PRODUCTION_RECONCILE_AUTHORIZATION)).status, 401);
  assert.equal((await call({ environment: 'SANDBOX' })).status, 422);
  assert.equal((await call({ product_id: 'onlyfast2027sportsman:monthly' })).status, 422);
  assert.equal((await call({ app_id: 'appd348665a60' })).status, 422);
  assert.equal((await call({ aliases: [owner, other] })).status, 409);
  assert.deepEqual(fetched, []);
  assert.equal((await call({ transaction_id: 'pending-read-replication' })).status, 503);
  assert.deepEqual(applies, []);
  assert.equal((await call({})).status, 200);
  assert.equal(applies[0].p_event_id, event.id);
  assert.equal(applies[0].p_snapshot.subscriptions[0].lineage_id, event.original_transaction_id);
  assert.equal(applies[0].p_snapshot.subscriptions[0].price_amount, 5);
});

test('production reconciliation needs its own credential, a real account and a matching RevenueCat subscriber', async () => {
  const { handler, applies } = fixture('reconcile', env, profile(false, other));
  const worker = env.BILLING2027_PRODUCTION_RECONCILE_AUTHORIZATION;
  assert.equal((await handler(request(worker, { provider: 'stripe', user_id: owner }))).status, 400);
  assert.equal((await handler(request(worker, { provider: 'revenuecat', user_id: other }))).status, 404);
  assert.equal((await handler(request(worker, { provider: 'revenuecat', user_id: owner }))).status, 409);
  assert.deepEqual(applies, []);
});

test('production mapping rejects sandbox and unowned active receipts and checks exact Pro trial duration', () => {
  assert.throws(() => mapRevenueCat2027(profile(true), [appProduct], now, null, 'production'), /WRONG_BILLING_ENVIRONMENT/);
  assert.throws(() => mapRevenueCat2027(profile(), [appProduct], now), /WRONG_BILLING_ENVIRONMENT/);
  const shared = profile();
  shared.subscriber.subscriptions[sku].ownership_type = 'FAMILY_SHARED';
  assert.throws(() => mapRevenueCat2027(shared, [appProduct], now, null, 'production'), /UNVERIFIED_PRODUCTION_TRANSACTION/);
  const trial = profile();
  trial.subscriber.subscriptions[sku].period_type = 'trial';
  const intro = { ...appProduct, legacy: false, intro_days: 14 };
  assert.throws(() => mapRevenueCat2027(trial, [intro], now, null, 'production'), /UNEXPECTED_INTRODUCTORY_TRIAL_TERMS/);
  trial.subscriber.subscriptions[sku].expires_date = new Date(Date.parse(start) + 14 * day).toISOString();
  assert.equal(mapRevenueCat2027(trial, [intro], now, null, 'production').subscriptions[0].status, 'trialing');
});

test('2027 Apple Pro Monthly offer uses the verified store period through sync, cancellation, expiry and paid renewal', async () => {
  const product: RegistryProduct = { ...appProduct, id: 'prod6cb1efb920',
    product_id: 'app.onlyfast.2027.pro_monthly', legacy: false, intro_days: 14 };
  const base = profile();
  const subscription = base.subscriber.subscriptions[sku];
  subscription.store_transaction_id = '1000000000000137';
  const subscriber = { ...base, subscriber: { ...base.subscriber, subscriptions: { [product.product_id]: subscription } } };
  const entitlement = subscriber.subscriber.entitlements['OnlyFast Pro'];
  entitlement.product_identifier = product.product_id;
  const lookedUp: AppleOfferPurchase[] = [];
  const signed = { bundleId: 'app.onlyfast', environment: 'Production', productId: product.product_id,
    transactionId: subscription.store_transaction_id, purchaseDate: Date.parse(start), expiresDate: Date.parse(expiration),
    inAppOwnershipType: 'PURCHASED', offerIdentifier: 'TULSA2027', offerType: 3, offerDiscountType: 'FREE_TRIAL',
    offerPeriod: 'P1M', price: 0 };
  const verifyOffer: AppleOfferVerifier = async purchase => {
    lookedUp.push(purchase);
    return matchesTulsaOffer(signed, purchase);
  };
  const { handler, applies } = fixture('revenuecat-webhook', env, subscriber, [product], verifyOffer);
  const deliver = (type: string, period_type: string, offer_code: string | null, price_in_purchased_currency: number) =>
    handler(request('Bearer webhook-fixture', { api_version: '1.0', event: { ...event, type, period_type, offer_code,
      price_in_purchased_currency, product_id: product.product_id, transaction_id: subscription.store_transaction_id } }));

  for (const period of ['normal', 'promotional', 'trial']) {
    subscription.period_type = period;
    assert.equal((await deliver('INITIAL_PURCHASE', period.toUpperCase(), 'TULSA2027', 0)).status, 200);
    const verified = applies.at(-1).p_snapshot.subscriptions[0];
    // Only promotional and trial snapshots here have signed free-offer proof.
    const signedFreePeriod = period !== 'normal';
    assert.deepEqual([verified.registry_id, verified.status, verified.expires_at, verified.will_renew],
      [product.id, signedFreePeriod ? 'trialing' : 'active', expiration, true]);
    assert.equal(verified.trial_ends_at, signedFreePeriod ? expiration : null);
    assert.equal(verified.price_amount, null);
  }
  assert.equal(lookedUp.length, 2);
  const unverified = fixture('revenuecat-webhook', env, subscriber, [product], async () => false);
  assert.equal((await unverified.handler(request('Bearer webhook-fixture', { api_version: '1.0', event: {
    ...event, type: 'INITIAL_PURCHASE', period_type: 'TRIAL', offer_code: 'TULSA2027', product_id: product.product_id,
    transaction_id: subscription.store_transaction_id } }))).status, 502);
  assert.equal(unverified.applies.length, 0);

  const sync = fixture('sync', env, subscriber, [product], verifyOffer);
  assert.equal((await sync.handler(request('Bearer user-JWT'))).status, 200);
  assert.equal(sync.applies[0].p_snapshot.subscriptions[0].status, 'trialing');
  const reconcile = fixture('reconcile', env, subscriber, [product], verifyOffer);
  assert.equal((await reconcile.handler(request('Bearer worker-fixture', { provider: 'revenuecat', user_id: owner }))).status, 200);
  assert.equal(reconcile.applies[0].p_snapshot.subscriptions[0].status, 'trialing');
  const canceled = { ...subscription, unsubscribe_detected_at: new Date(now).toISOString() };
  subscriber.subscriber.subscriptions[product.product_id] = canceled;
  assert.equal((await deliver('CANCELLATION', 'PROMOTIONAL', 'TULSA2027', 0)).status, 200);
  assert.deepEqual([applies.at(-1).p_snapshot.subscriptions[0].status, applies.at(-1).p_snapshot.subscriptions[0].will_renew],
    ['trialing', false]);
  subscriber.request_date_ms = Date.parse(expiration);
  assert.equal((await mapRevenueCat2027WithAppleOffer(subscriber, [product], subscriber.request_date_ms,
    null, 'production', verifyOffer)).subscriptions[0].status, 'expired');

  subscriber.request_date_ms = now;
  subscriber.subscriber.subscriptions[product.product_id] = subscription;
  subscription.period_type = 'normal';
  subscription.store_transaction_id = 'first-paid-charge';
  assert.equal((await deliver('RENEWAL', 'NORMAL', null, 7.99)).status, 200);
  assert.equal(applies.at(-1).p_snapshot.subscriptions[0].status, 'active');
  assert.equal(applies.at(-1).p_snapshot.subscriptions[0].trial_ends_at, null);
  assert.equal(applies.at(-1).p_snapshot.subscriptions[0].price_amount, 7.99);
  assert.equal(applies.at(-1).p_snapshot.subscriptions[0].confirmed_trial_conversion, undefined);

  subscription.period_type = 'trial';
  subscription.is_sandbox = true;
  subscription.store_transaction_id = signed.transactionId;
  const sandboxProduct: RegistryProduct = { ...product, environment: 'sandbox' };
  const accelerated = Date.parse(start) + 300_000;
  subscription.expires_date = new Date(accelerated).toISOString();
  subscriber.request_date_ms = Date.parse(start) + 60_000;
  const sandboxSignature = { ...signed, environment: 'Sandbox', expiresDate: accelerated };
  const verifySandbox: AppleOfferVerifier = async purchase => matchesTulsaOffer(sandboxSignature, purchase);
  const sandboxMapping = await mapRevenueCat2027WithAppleOffer(subscriber, [sandboxProduct], subscriber.request_date_ms,
    null, 'sandbox', verifySandbox);
  assert.equal(sandboxMapping.subscriptions[0].status, 'trialing');
  assert.equal(sandboxMapping.subscriptions[0].trial_ends_at, subscription.expires_date);
  subscription.period_type = 'promotional';
  subscription.ownership_type = 'FAMILY_SHARED';
  assert.throws(() => mapRevenueCat2027(subscriber, [sandboxProduct], subscriber.request_date_ms), /INVALID_PROVIDER_PURCHASE_STATE/);
  const legacyPromo = profile();
  legacyPromo.subscriber.subscriptions[sku].period_type = 'promotional';
  assert.throws(() => mapRevenueCat2027(legacyPromo, [appProduct], now, null, 'production'), /INVALID_PROVIDER_PURCHASE_STATE/);
});

test('Apple offer verification binds the signed offer to the exact receipt and environment', () => {
  const purchase: AppleOfferPurchase = { environment: 'production', transactionId: '1000000000000137',
    purchasedAt: 1798850000000, expiresAt: 1801528400000, refunded: false };
  const signed = { bundleId: 'app.onlyfast', environment: 'Production', productId: 'app.onlyfast.2027.pro_monthly',
    transactionId: purchase.transactionId, purchaseDate: purchase.purchasedAt, expiresDate: purchase.expiresAt,
    inAppOwnershipType: 'PURCHASED', offerIdentifier: 'TULSA2027', offerType: 3, offerDiscountType: 'FREE_TRIAL',
    offerPeriod: 'P1M', price: 0 };
  assert.equal(matchesTulsaOffer(signed, purchase), true);
  for (const mismatch of [{ bundleId: 'other.app' }, { environment: 'Sandbox' }, { productId: sku }, { transactionId: '2' },
    { purchaseDate: 2 }, { expiresDate: 3 }, { inAppOwnershipType: 'FAMILY_SHARED' }, { offerType: 1 },
    { offerIdentifier: 'OTHER' }, { offerDiscountType: 'PAY_UP_FRONT' }, { offerPeriod: 'P2W' },
    { price: 7990 }, { revocationDate: 1798850300000 }]) {
    assert.equal(matchesTulsaOffer({ ...signed, ...mismatch }, purchase), false, JSON.stringify(mismatch));
  }
});
