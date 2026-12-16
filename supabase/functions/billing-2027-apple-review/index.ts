import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2';
import type { JWSTransactionDecodedPayload } from 'npm:@apple/app-store-server-library@3.1.0';
import { appleServerApiToken, verifyAppleServerJws } from '../_shared/billing2027-apple-trial.ts';
import { registryProduct, type RegistryProduct } from '../_shared/subscription-catalog-2027.ts';

const production = 'https://thpyjvwtfvfxiufchrxn.supabase.co';
const skus = new Set(['app.onlyfast.2027.sportsman', 'app.onlyfast.2027.pro_monthly',
  'app.onlyfast.2027.pro_annual', 'app.onlyfast.2027.factory']);
const headers = {
  'Content-Type': 'application/json', 'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
const rank = { sportsman: 1, pro: 2, factory: 3 };

type Subscription = {
  store: string; is_sandbox: boolean; ownership_type: string; store_transaction_id: string;
  expires_date: string; refunded_at?: string; unsubscribe_detected_at?: string;
};
type Snapshot = {
  request_date_ms: number;
  subscriber?: {
    original_app_user_id: string;
    subscriptions: Record<string, Subscription>;
    entitlements: Record<string, { product_identifier: string; expires_date: string }>;
  };
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (Deno.env.get('SUPABASE_URL') !== production) return json({ error: 'Review unavailable' }, 503);
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in first' }, 401);
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
  const viewer = createClient(production, Deno.env.get('SUPABASE_ANON_KEY')!, {
    ...clientOptions, global: { headers: { Authorization: authorization } },
  });
  const account = await viewer.auth.getUser(authorization.slice(7));
  if (account.error || !account.data.user) return json({ error: 'Invalid session' }, 401);
  const user = account.data.user.id;
  const access = await viewer.rpc('get_onlyfast_apple_review_access');
  if (access.error || access.data !== true) return json({ error: 'Review access unavailable' }, 403);

  try {
    const providerKey = Deno.env.get('BILLING2027_PRODUCTION_REVENUECAT_SECRET_API_KEY') ||
      Deno.env.get('REVENUECAT_SECRET_API_KEY');
    if (!providerKey) throw new Error('RevenueCat unavailable');
    const rc = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(user), {
      headers: { Authorization: 'Bearer ' + providerKey }, redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (!rc.ok) throw new Error('RevenueCat unavailable');
    const data = await rc.json() as Snapshot;
    const subscriber = data.subscriber;
    const now = Date.now();
    if (subscriber?.original_app_user_id !== user || !subscriber.subscriptions || !subscriber.entitlements ||
        !Number.isSafeInteger(data.request_date_ms) || Math.abs(data.request_date_ms - now) > 300_000) {
      throw new Error('RevenueCat account mismatch');
    }
    // This lane is exclusively for a demo account. Never reuse it for a live subscriber.
    if (Object.values(subscriber.subscriptions).some(s => s.is_sandbox !== true)) {
      return json({ error: 'Review access unavailable' }, 403);
    }
    const purchases = Object.entries(subscriber.subscriptions).filter(([sku, item]) =>
      skus.has(sku) && item.store === 'app_store' && !item.refunded_at && Date.parse(item.expires_date) > now);
    const subscription = await verifiedSubscription(purchases, subscriber.entitlements, user, now);
    return json({
      subscription: {
        version: 1, user_id: user, server_now: new Date(now).toISOString(),
        tier: subscription?.tier ?? 'rookie', valid_until: subscription?.expiration ?? null,
        provider: subscription ? 'revenuecat' : null, store: subscription ? 'app_store' : null,
        interval: subscription?.interval ?? null, status: subscription?.status ?? null,
        expires_at: subscription?.expiration ?? null, trial_ends_at: subscription?.trialEnd ?? null,
        will_renew: subscription?.willRenew ?? null,
        promo_claimed_at: null, promo_expires_at: null, claim_eligible: false,
        claim_window_start: '2027-01-01T08:00:00Z', claim_window_end: '2027-01-31T08:00:00Z',
        grandfathered: false, protection_status: null, protection_ends_at: null,
      },
    });
  } catch {
    return json({ error: 'Apple sandbox subscription could not be verified' }, 503);
  }
});

async function verifiedSubscription(purchases: [string, Subscription][],
  entitlements: NonNullable<Snapshot['subscriber']>['entitlements'], user: string, now: number) {
  if (purchases.length === 0) return null;
  const admin = createClient(production, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const registry = await admin.rpc('billing2027_registry');
  if (registry.error || !Array.isArray(registry.data)) throw new Error('Registry unavailable');
  const token = await appleServerApiToken(Deno.env.get);
  const results = await Promise.all(purchases.map(async ([sku, item]) => {
    const product = registryProduct(registry.data as RegistryProduct[], {
      provider: 'revenuecat', environment: 'production', app_id: 'app82192c9834',
      store: 'app_store', product_id: sku,
    });
    const entitlement = entitlements[product.entitlement ?? ''];
    if (entitlement?.product_identifier !== sku || !(Date.parse(entitlement.expires_date) > now)) return null;
    const transactionId = String(item.store_transaction_id ?? '');
    if (!/^\d+$/.test(transactionId) || item.ownership_type !== 'PURCHASED') {
      throw new Error('Apple transaction missing');
    }
    const apple = await fetch('https://api.storekit-sandbox.apple.com/inApps/v1/transactions/' + transactionId, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (!apple.ok) throw new Error('Apple transaction unavailable');
    const { signedTransactionInfo } = await apple.json();
    const t = await verifyAppleServerJws<JWSTransactionDecodedPayload>(signedTransactionInfo);
    if (t.transactionId !== transactionId || t.bundleId !== 'app.onlyfast' || t.environment !== 'Sandbox' ||
        t.productId !== sku || t.inAppOwnershipType !== 'PURCHASED' || t.revocationDate || t.isUpgraded ||
        (t.appAccountToken && t.appAccountToken.toLowerCase() !== user) ||
        !t.expiresDate || t.expiresDate <= now || t.expiresDate !== Date.parse(item.expires_date)) {
      throw new Error('Apple transaction mismatch');
    }
    const trial = t.offerType === 1 && (t.offerDiscountType === 'FREE_TRIAL' || t.price === 0);
    if (trial && product.intro_days !== 14) throw new Error('Unexpected trial product');
    const expiration = new Date(t.expiresDate).toISOString();
    return { tier: product.tier, interval: product.interval, expiration,
      status: trial ? 'trialing' : 'active', trialEnd: trial ? expiration : null,
      willRenew: item.unsubscribe_detected_at ? false : null };
  }));
  return results.filter(result => result !== null).sort((a, b) => rank[b.tier] - rank[a.tier])[0] ?? null;
}
