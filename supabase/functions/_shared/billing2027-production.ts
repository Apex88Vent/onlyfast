import { billing2027Handler } from './billing2027-handlers.ts';
import { authorizationMatches, webhookUserIds } from './revenuecat.ts';
import { mapRevenueCat2027WithAppleOffer, type RegistryProduct, type VerifiedSubscription } from './subscription-catalog-2027.ts';
import type { AppleOfferVerifier } from './billing2027-apple-offer.ts';

export const PRODUCTION_BILLING_URL = 'https://thpyjvwtfvfxiufchrxn.supabase.co';
type Action = 'sync' | 'reconcile' | 'revenuecat-webhook';
type Env = Parameters<typeof billing2027Handler>[1];
type ClientFactory = Parameters<typeof billing2027Handler>[2];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const handledEvents = new Set([
  'INITIAL_PURCHASE', 'RENEWAL', 'CANCELLATION', 'UNCANCELLATION', 'EXPIRATION',
  'BILLING_ISSUE', 'PRODUCT_CHANGE', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_EXTENDED', 'REFUND_REVERSED',
]);
const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

type AppleTrialVerifier = (env: Env, subscription: VerifiedSubscription, event: object) => Promise<object | null>;

export function nativeBilling2027Handler(action: Action, env: Env, createClient: ClientFactory,
  fetcher: typeof fetch = fetch, verifyAppleTrial?: AppleTrialVerifier, verifyOffer?: AppleOfferVerifier) {
  if (env('SUPABASE_URL') !== PRODUCTION_BILLING_URL) return billing2027Handler(action, env, createClient, fetcher, verifyOffer);

  return async (req: Request): Promise<Response> => {
    const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
    // Reuse the existing production-only subscriber reader without exporting its value.
    const providerKey = env('BILLING2027_PRODUCTION_REVENUECAT_SECRET_API_KEY') || env('REVENUECAT_SECRET_API_KEY');
    if (env('SUPABASE_URL') !== PRODUCTION_BILLING_URL || env('BILLING_2027_ENVIRONMENT') !== 'production' ||
        env('BILLING2027_PRODUCTION_INGESTION_ENABLED') !== 'true' || !serviceKey || !providerKey) {
      return json({ error: 'Production billing ingestion is unavailable' }, 503);
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    const authorization = req.headers.get('Authorization') || '';
    const secretName = action === 'reconcile' ? 'BILLING2027_PRODUCTION_RECONCILE_AUTHORIZATION' :
      'BILLING2027_PRODUCTION_REVENUECAT_WEBHOOK_AUTHORIZATION';
    if (action === 'sync' ? !authorization.startsWith('Bearer ') : !authorizationMatches(authorization, env(secretName) || '')) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(PRODUCTION_BILLING_URL, serviceKey, clientOptions);
    let userId: string;
    let event: any;
    try {
      if (action === 'sync') {
        const result = await admin.auth.getUser(authorization.slice(7));
        userId = result.data?.user?.id;
        if (result.error || !uuid.test(userId)) return json({ error: 'Invalid session' }, 401);
      } else {
        let body;
        try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
        if (action === 'reconcile') {
          userId = body?.user_id;
          if (body?.provider !== 'revenuecat' || !uuid.test(userId)) return json({ error: 'Explicit native account required' }, 400);
        } else {
          event = body?.event;
          if (body?.api_version !== '1.0' || typeof event?.id !== 'string' || !event.id.trim() || event.id.length > 200 ||
              typeof event.type !== 'string' || !Number.isSafeInteger(event.event_timestamp_ms) ||
              event.event_timestamp_ms < 0 || event.event_timestamp_ms > Date.now() + 300_000) return json({ error: 'Invalid event' }, 400);
          if (event.type === 'TEST') return json({ received: true });
          if (event.environment !== 'PRODUCTION') return json({ error: 'Production event required' }, 422);
          let ids: string[];
          try { ids = webhookUserIds(event); }
          catch { return json({ error: 'Provider identity requires ownership review' }, 409); }
          if (event.type === 'TRANSFER' || ids.length !== 1 || !uuid.test(ids[0])) {
            return json({ error: 'Provider identity requires ownership review' }, 409);
          }
          [userId] = ids;
          if (!handledEvents.has(event.type)) return json({ error: 'Event type requires review' }, 422);
        }
        const account = await admin.auth.admin.getUserById(userId);
        if (account.error?.status === 404 || !account.error && !account.data?.user) {
          return action === 'revenuecat-webhook' ? json({ received: true, ignored: 'deleted-account' }) : json({ error: 'Account not found' }, 404);
        }
        if (account.error || account.data.user.id !== userId) throw new Error('ACCOUNT_LOOKUP_FAILED');
      }

      const registry = await admin.rpc('billing2027_registry');
      if (registry.error || !Array.isArray(registry.data) || !registry.data.length) throw new Error('REGISTRY_UNAVAILABLE');
      const rows: RegistryProduct[] = registry.data;
      const eventStore = event?.store === 'APP_STORE' ? 'app_store' : event?.store === 'PLAY_STORE' ? 'play_store' : null;
      const eventProduct = event && rows.find(p => p.enabled && p.provider === 'revenuecat' && p.environment === 'production' &&
        p.app_id === event.app_id && p.store === eventStore && p.product_id === event.product_id);
      if (event && !eventProduct) return json({ error: 'Unregistered production app or product' }, 422);

      const response = await fetcher('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(userId), {
        headers: { Authorization: 'Bearer ' + providerKey }, signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error('PROVIDER_UNAVAILABLE');
      const body = await response.json();
      const original = body?.subscriber?.original_app_user_id;
      const anonymous = typeof original === 'string' && /^\$RCAnonymousID:[a-f0-9]{32}$/i.test(original);
      const review = () => json({ error: 'Provider ownership requires review' }, 409);
      if (original !== userId && !anonymous) return review();
      if (anonymous && event && (event.app_user_id !== userId || event.original_app_user_id !== original ||
          !Array.isArray(event.aliases) || !event.aliases.includes(userId) ||
          event.aliases.some((id: unknown) => id !== userId && id !== original))) return review();
      const snapshot = await mapRevenueCat2027WithAppleOffer(body, rows, Date.now(), null, 'production', verifyOffer);
      let appleTrial: VerifiedSubscription | undefined;

      // The authenticated lookup can confirm an empty account. It cannot establish
      // ownership of a purchase made under an anonymous RevenueCat identity.
      if (anonymous && !event) {
        if (action !== 'sync') return review();
        const actor = createClient(PRODUCTION_BILLING_URL, serviceKey, { ...clientOptions, global: { headers: { Authorization: authorization } } });
        const status = await actor.rpc('get_onlyfast_2027_billing_status');
        if (status.error || status.data?.user_id !== userId) throw new Error('STATUS_UNAVAILABLE');
        const empty = Object.keys(body.subscriber.subscriptions).length === 0 &&
          Object.keys(body.subscriber.entitlements).length === 0 &&
          Object.keys(body.subscriber.non_subscriptions ?? {}).length === 0;
        if (!empty && status.data.provider !== 'revenuecat') return review();
        return json({ subscription: status.data });
      }

      if (event) {
        const subscription = snapshot.subscriptions.find(s => s.registry_id === eventProduct.id &&
          s.transaction_id && s.transaction_id === String(event.transaction_id));
        // Only an authenticated, single-account webhook matching the fetched
        // transaction may establish a new binding. Keep receipt/lineage checks in SQL.
        if (anonymous && (!subscription || !event.original_transaction_id || event.is_family_share ||
            snapshot.subscriptions.some(s => s !== subscription && s.status !== 'expired' && s.status !== 'refunded'))) {
          return !subscription && ['INITIAL_PURCHASE','RENEWAL'].includes(event.type)
            ? json({ error: 'Awaiting provider transaction verification' }, 503) : review();
        }
        if (subscription) {
          if (typeof event.original_transaction_id === 'string' && event.original_transaction_id) subscription.lineage_id = event.original_transaction_id;
          if (eventProduct.id === 'apple_pro_production' && event.type === 'INITIAL_PURCHASE' &&
              event.period_type === 'TRIAL' && subscription.status === 'trialing' && !event.is_family_share) {
            appleTrial = subscription;
          }
          // A discounted or trial charge is insufficient evidence of accepted renewal terms.
          const converted = event.type === 'RENEWAL' && event.is_trial_conversion === true && subscription.status === 'active';
          const regularPeriod = event.period_type === 'NORMAL' || converted && event.period_type === 'TRIAL';
          if (['INITIAL_PURCHASE','RENEWAL'].includes(event.type) && regularPeriod && !event.offer_code &&
              !event.is_family_share && !event.discount_identifier && !(event.discount_amount > 0) &&
              !(event.discount_percentage > 0) && Number.isFinite(event.price_in_purchased_currency) &&
              event.price_in_purchased_currency > 0 && /^[A-Z]{3}$/.test(event.currency || '')) {
            subscription.price_amount = event.price_in_purchased_currency;
            subscription.currency = event.currency;
            if (converted && eventProduct.legacy && eventProduct.tier === 'pro' && subscription.lineage_id) {
              subscription.confirmed_trial_conversion = true;
              if (/^[A-Z]{2}$/.test(event.country_code || '')) subscription.reported_country_code = event.country_code;
            }
          }
        } else if (['INITIAL_PURCHASE','RENEWAL'].includes(event.type)) {
          // Retry if RevenueCat has delivered a charge before its read API sees
          // it. Keep older charges in the delivery review queue for history proof.
          const superseded = snapshot.subscriptions.some(s => s.registry_id === eventProduct.id &&
            Date.parse(s.period_started_at || '') > event.event_timestamp_ms);
          return superseded ? json({ error: 'Superseded charge requires history review' }, 409)
            : json({ error: 'Awaiting provider transaction verification' }, 503);
        }
      }

      const result = await admin.rpc('billing2027_apply_snapshot', {
        p_uid: userId, p_snapshot: snapshot, p_event_id: event?.id ?? action + ':' + crypto.randomUUID(),
        p_event_type: event?.type ?? (action === 'sync' ? 'AUTHENTICATED_SYNC' : 'RECONCILE'),
      });
      if (result.error || !['applied','duplicate','stale'].includes(result.data)) throw new Error('DATABASE_REJECTED');
      if (appleTrial && verifyAppleTrial && result.data !== 'stale') {
        try {
          const terms = await verifyAppleTrial(env, appleTrial, event);
          if (terms) {
            const saved = await admin.rpc('billing2027_record_apple_trial_terms', {
              p_uid: userId, p_event_id: event.id, p_terms: terms,
            });
            if (saved.error || saved.data !== true) {
              console.warn('Apple terms write requires retry', /^[A-Z0-9]{5,8}$/.test(saved.error?.code || '') ? saved.error.code : 'REJECTED');
              return json({ error: 'Apple trial terms verification pending' }, 503);
            }
          }
        } catch (error) {
          const info = error as { name?: string; message?: string; httpStatusCode?: number; status?: number };
          const message = info.message || '';
          console.warn('Apple terms verification requires retry', {
            kind: /^[A-Za-z][A-Za-z0-9]{0,35}$/.test(info.name || '') ? info.name : 'Unknown',
            stage: /^APPLE_[A-Z_]+$/.test(message) ? message : undefined,
            runtime: /not implemented|ocsp|x509|network|connect/.exec(message.toLowerCase())?.[0],
            http: Number.isInteger(info.httpStatusCode) ? info.httpStatusCode : undefined,
            verification: Number.isInteger(info.status) ? info.status : undefined,
          });
          // The enrollment is already durable. A provider retry reuses its
          // event ID and retries only the idempotent evidence write.
          return json({ error: 'Apple trial terms verification pending' }, 503);
        }
      }
      if (action === 'sync') {
        const actor = createClient(PRODUCTION_BILLING_URL, serviceKey, { ...clientOptions, global: { headers: { Authorization: authorization } } });
        const status = await actor.rpc('get_onlyfast_2027_billing_status');
        if (status.error || status.data?.user_id !== userId) throw new Error('STATUS_UNAVAILABLE');
        return json({ subscription: status.data });
      }
      return json(action === 'reconcile' ? { reconciled: true, outcome: result.data } : { received: true, outcome: result.data });
    } catch {
      return json({ error: 'Production verification failed. Retry or contact support.' }, 502);
    }
  };
}
