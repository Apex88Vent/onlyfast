import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeBilling2027Handler, PRODUCTION_BILLING_URL } from '../supabase/functions/_shared/billing2027-production.ts';
import { mapRevenueCat2027, TESTING_BILLING_URL, type RegistryProduct } from '../supabase/functions/_shared/subscription-catalog-2027.ts';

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
  subscriber = profile()) {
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
        if (name === 'billing2027_registry') return { data: [appProduct] };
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
  });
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
