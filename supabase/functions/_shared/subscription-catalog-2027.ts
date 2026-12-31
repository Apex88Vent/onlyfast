// Server-only catalog contracts. Prices and display labels never authorize access.
import { SANDBOX_PRO_TRIALS_2027, validateSandboxTrial2027, type SandboxTrialEvidence2027 } from './revenuecat-sandbox-2027.ts';
import { appleProMonthly2027, type AppleOfferPurchase, type AppleOfferVerifier } from './billing2027-apple-offer.ts';
export const TESTING_BILLING_URL = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
export const LAUNCH_2027 = '2027-01-01T08:00:00Z';
export const ROOKIE_CLAIM_END = '2027-01-31T08:00:00Z';
export const DAY_MS = 86_400_000;
export type BillingTier = 'sportsman' | 'pro' | 'factory';
export type RegistryProduct = {
  id: string; provider: 'revenuecat' | 'stripe'; environment: 'sandbox' | 'production';
  app_id: string; store: 'app_store' | 'play_store' | 'stripe'; product_id: string;
  base_plan: string; interval: 'month' | 'year'; tier: BillingTier; entitlement: string | null;
  legacy: boolean; enabled: boolean; intro_days: number; duration_verified: boolean;
};
export const ACQUISITION_2027 = [
  { key: 'sportsman_monthly', tier: 'sportsman', interval: 'month', usd: 4.99, intro_days: 0 },
  { key: 'pro_monthly', tier: 'pro', interval: 'month', usd: 7.99, intro_days: 14 },
  { key: 'pro_annual', tier: 'pro', interval: 'year', usd: 60, intro_days: 14 },
  { key: 'factory_monthly', tier: 'factory', interval: 'month', usd: 14.99, intro_days: 0 },
] as const;

export function assertTestingBilling(env: (name: string) => string | undefined) {
  if (env('SUPABASE_URL') !== TESTING_BILLING_URL || env('ONLYFAST_2027_BILLING_ENABLED') !== 'true' ||
      env('BILLING_2027_ENVIRONMENT') !== 'sandbox') throw new Error('TESTING_BILLING_NOT_ENABLED');
}

export function registryProduct(rows: RegistryProduct[], input: {
  provider: string; environment: string; app_id: string; store: string; product_id: string; base_plan?: string;
}) {
  const matches = rows.filter(p => p.enabled && p.provider === input.provider && p.environment === input.environment &&
    p.app_id === input.app_id && p.store === input.store && p.product_id === input.product_id &&
    p.base_plan === (input.base_plan || ''));
  if (matches.length !== 1) throw new Error('UNKNOWN_OR_AMBIGUOUS_BILLING_PRODUCT');
  const p = matches[0];
  if (!p.duration_verified || !['sportsman','pro','factory'].includes(p.tier) ||
      !['month','year'].includes(p.interval) || p.interval === 'year' && p.tier !== 'pro' ||
      p.provider === 'revenuecat' && p.tier === 'sportsman' && ['OnlyFast Pro','OnlyFast Teams'].includes(p.entitlement || '') ||
      p.intro_days !== (p.legacy ? 0 : p.tier === 'pro' ? 14 : 0)) throw new Error('UNVERIFIED_BILLING_PRODUCT_TERMS');
  return p;
}

export type VerifiedSubscription = {
  registry_id: string; provider_key: string; lineage_id: string | null; transaction_id: string | null;
  status: 'active' | 'trialing' | 'grace' | 'expired' | 'refunded'; expires_at: string;
  started_at: string; trial_ends_at: string | null; will_renew: boolean | null;
  price_amount: number | null; price_unit: 'major' | 'minor'; currency: string | null;
  period_started_at?: string; billing_retry?: boolean; confirmed_trial_conversion?: boolean; reported_country_code?: string;
};
export type VerifiedSnapshot = {
  provider: 'revenuecat' | 'stripe'; environment: 'sandbox' | 'production'; observed_at: string;
  subscriptions: VerifiedSubscription[];
};
type SandboxTrialContext = { user_id: string; evidence: SandboxTrialEvidence2027[] } | null;

class AppleOfferVerificationRequired extends Error {
  readonly purchase: AppleOfferPurchase;

  constructor(message: string, purchase: AppleOfferPurchase) {
    super(message);
    this.purchase = purchase;
  }
}

export async function mapRevenueCat2027WithAppleOffer(body: unknown, rows: RegistryProduct[], now: number,
  trialContext: SandboxTrialContext, environment: VerifiedSnapshot['environment'], verifyOffer?: AppleOfferVerifier) {
  try {
    return mapRevenueCat2027(body, rows, now, trialContext, environment);
  } catch (error) {
    if (!(error instanceof AppleOfferVerificationRequired) || !verifyOffer || !await verifyOffer(error.purchase)) throw error;
    return mapRevenueCat2027(body, rows, now, trialContext, environment, error.purchase.transactionId);
  }
}

const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const date = (v: unknown) => {
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) throw new Error('INVALID_PROVIDER_DATE');
  return new Date(v).toISOString();
};

// Input is fetched by server secret for ONE authenticated UUID. Never a request body.
// A full native snapshot replaces this user's native stream atomically in SQL.
export function mapRevenueCat2027(body: any, rows: RegistryProduct[], now = Date.now(),
  trialContext: SandboxTrialContext = null, environment: VerifiedSnapshot['environment'] = 'sandbox',
  verifiedAppleOfferTransactionId?: string): VerifiedSnapshot {
  if (!record(body?.subscriber?.entitlements) || !record(body?.subscriber?.subscriptions) ||
      !Number.isSafeInteger(body.request_date_ms) || Math.abs(body.request_date_ms - now) > 300_000) {
    throw new Error('INVALID_REVENUECAT_SNAPSHOT');
  }
  const subscriptions: VerifiedSubscription[] = [];
  for (const [key, raw] of Object.entries(body.subscriber.subscriptions)) {
    if (!record(raw) || !['app_store','play_store'].includes(raw.store)) continue;
    if (raw.is_sandbox !== (environment === 'sandbox')) throw new Error('WRONG_BILLING_ENVIRONMENT');
    const store = raw.store;
    const app_id = store === 'app_store' ? 'app82192c9834' : 'appd348665a60';
    // REST v1 may omit the plan suffix from the dictionary key. A conflicting
    // suffix/explicit plan must never select a different registry row.
    const suffix = key.split(':')[1] || '';
    if (raw.product_plan_identifier != null && (typeof raw.product_plan_identifier !== 'string' ||
      suffix && raw.product_plan_identifier !== suffix)) throw new Error('MISMATCHED_PRODUCT_PLAN');
    const base_plan = store === 'play_store' ? raw.product_plan_identifier || suffix : '';
    const sku = store === 'play_store' && base_plan ? key.split(':')[0] + ':' + base_plan : key;
    const expiration = date(raw.expires_date);
    const grace = raw.grace_period_expires_date ? date(raw.grace_period_expires_date) : null;
    let p: RegistryProduct;
    try {
      p = registryProduct(rows, { provider:'revenuecat', environment, app_id, store, product_id:sku, base_plan });
    } catch (error) {
      // An old receipt for a retired product must not prevent a current,
      // mapped Pro subscription from syncing. Unresolved current access fails closed.
      if (!(error instanceof Error) || error.message!=='UNKNOWN_OR_AMBIGUOUS_BILLING_PRODUCT' ||
        Date.parse(expiration)>now || (grace && Date.parse(grace)>now) ||
        Object.values(body.subscriber.entitlements).some(e => record(e) && [key,sku].includes(e.product_identifier) &&
          [e.expires_date,e.grace_period_expires_date].some(end => end != null && Date.parse(date(end))>now))) throw error;
      continue;
    }
    const entitlement = body.subscriber.entitlements[p.entitlement || ''];
    const matched = record(entitlement) && [key,sku].includes(entitlement.product_identifier) &&
      (entitlement.product_plan_identifier == null || entitlement.product_plan_identifier === base_plan);
    const started_at = date(raw.original_purchase_date || raw.purchase_date);
    const lastPurchase = date(raw.purchase_date);
    const end = matched && entitlement.grace_period_expires_date ? date(entitlement.grace_period_expires_date) : null;
    const expires_at = new Date(Math.max(Date.parse(expiration), ...[grace,end].filter(Boolean).map(x=>Date.parse(x!)))).toISOString();
    const period = String(raw.period_type).toLowerCase();
    const transaction = raw.store_transaction_id;
    // RevenueCat v1 can omit ownership_type for Play. Only accept a direct,
    // identified production purchase with the matching entitlement and Play order.
    // The handler verifies original_app_user_id and SQL enforces receipt ownership.
    const playOrder = environment === 'production' && store === 'play_store' &&
      raw.ownership_type === undefined && !raw.is_family_share && matched &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.subscriber.original_app_user_id) &&
      typeof transaction === 'string' && /^GPA\.[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{5}(?:\.\.[0-9]+)?$/.test(transaction);
    const verifiedPurchase = (raw.ownership_type === 'PURCHASED' || playOrder) &&
      (typeof transaction === 'string' && !!transaction.trim() || Number.isSafeInteger(transaction) && transaction > 0);
    const appleProMonthly = store === 'app_store' && sku === appleProMonthly2027 && p.tier === 'pro' && !p.legacy;
    if ((!['normal','trial','intro'].includes(period) && !(appleProMonthly && period === 'promotional')) ||
      Date.parse(expiration) <= Date.parse(lastPurchase) ||
      Date.parse(started_at) > Date.parse(lastPurchase) || Date.parse(lastPurchase) > now + 300000 ||
      !p.legacy && period === 'intro') throw new Error('INVALID_PROVIDER_PURCHASE_STATE');

    const offerPurchase: AppleOfferPurchase | null = appleProMonthly && verifiedPurchase && /^\d+$/.test(String(transaction))
      ? { environment, transactionId: String(transaction), purchasedAt: Date.parse(lastPurchase),
        expiresAt: Date.parse(expiration), refunded: Boolean(raw.refunded_at) } : null;
    const verifiedAppleOffer = offerPurchase !== null && offerPurchase.transactionId === verifiedAppleOfferTransactionId;
    if (period === 'promotional' && !verifiedAppleOffer) {
      if (!offerPurchase) throw new Error('INVALID_PROVIDER_PURCHASE_STATE');
      throw new AppleOfferVerificationRequired('UNVERIFIED_APPLE_OFFER', offerPurchase);
    }
    const trial = period === 'trial' && !verifiedAppleOffer;
    if (trial && !p.legacy) {
      if (p.tier !== 'pro') throw new Error('UNEXPECTED_INTRODUCTORY_TRIAL_TERMS');
      if (environment === 'sandbox' && SANDBOX_PRO_TRIALS_2027[sku]) {
        try {
          validateSandboxTrial2027(sku,raw,trialContext?.user_id,trialContext?.evidence || [],now);
        } catch (error) {
          if (!offerPurchase || !(error instanceof Error) ||
              !['SANDBOX_TRIAL_EVIDENCE_REQUIRED','UNVERIFIED_SANDBOX_TRIAL'].includes(error.message)) throw error;
          throw new AppleOfferVerificationRequired(error.message, offerPurchase);
        }
      } else if (environment === 'production' && store === 'play_store' && verifiedPurchase &&
          sku === 'onlyfast2027promonthly:monthly' && base_plan === 'monthly' && p.interval === 'month' &&
          Date.parse(lastPurchase) >= Date.parse('2026-12-30T01:00:00Z') &&
          Date.parse(lastPurchase) < Date.parse('2027-02-01T08:00:00Z') &&
          Math.abs(Date.parse(expiration) - Date.parse(lastPurchase) - 30 * DAY_MS) <= 60_000) {
        // Play custom code trial. RevenueCat v1 verifies the transaction and term,
        // not the code text. Keep the original expiry and normal entitlement checks.
      } else if (Math.abs(Date.parse(expiration) - Date.parse(lastPurchase) - 14 * DAY_MS) >
          (environment === 'production' ? 60_000 : 0)) {
        // Play can timestamp the start a few seconds after calculating expiry.
        // Validate the term with bounded clock skew. Never recalculate the store expiry.
        if (offerPurchase) throw new AppleOfferVerificationRequired('UNEXPECTED_INTRODUCTORY_TRIAL_TERMS', offerPurchase);
        throw new Error('UNEXPECTED_INTRODUCTORY_TRIAL_TERMS');
      }
    }
    const freeTrial = trial || verifiedAppleOffer;
    const active = matched && Date.parse(expires_at) > now;
    if (environment === 'production' && active && !raw.refunded_at && !verifiedPurchase) {
      throw new Error('UNVERIFIED_PRODUCTION_TRANSACTION');
    }
    subscriptions.push({ registry_id:p.id, provider_key:store+':'+sku,
      // REST v1 does not guarantee original transaction lineage. Never fabricate it
      // from a renewal transaction or user UUID; grandfather evidence stays pending.
      lineage_id:null, transaction_id:raw.store_transaction_id ? String(raw.store_transaction_id) : null,
      status:raw.refunded_at ? 'refunded' : !active ? 'expired' : Date.parse(expiration)<=now ? 'grace' : freeTrial ? 'trialing' : 'active',
      expires_at, started_at, period_started_at:lastPurchase, trial_ends_at:freeTrial ? expiration : null,
      ...(raw.billing_issues_detected_at && !raw.refunded_at ? {billing_retry:true} : {}),
      will_renew:raw.unsubscribe_detected_at ? false : raw.billing_issues_detected_at ? null : true,
      price_amount:null, price_unit:'major', currency:null });
  }
  return { provider:'revenuecat', environment, observed_at:new Date(body.request_date_ms).toISOString(), subscriptions };
}

export function stripeInvoiceSubscription(invoice: any): string | null {
  const value = invoice?.parent?.type === 'subscription_details' ? invoice.parent.subscription_details?.subscription : invoice?.subscription;
  return typeof value === 'string' ? value : typeof value?.id === 'string' ? value.id : null;
}

export function mapStripe2027(s: any, rows: RegistryProduct[], app_id: string, now = Date.now()): VerifiedSubscription {
  if (!s || s.livemode !== false || typeof s.id !== 'string' || !s.id.startsWith('sub_')) throw new Error('WRONG_STRIPE_SUBSCRIPTION');
  if (!Array.isArray(s.items?.data) || s.items.data.length !== 1) throw new Error('SINGLE_SUBSCRIPTION_ITEM_REQUIRED');
  const item = s.items.data[0];
  const p = registryProduct(rows,{provider:'stripe',environment:'sandbox',app_id,store:'stripe',product_id:item.price?.id});
  if (item.price?.recurring?.interval !== p.interval || item.price?.recurring?.interval_count !== 1) throw new Error('WRONG_STRIPE_INTERVAL');
  const seconds = s.status === 'trialing' ? s.trial_end : item.current_period_end ?? s.current_period_end;
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || !Number.isSafeInteger(s.start_date)) throw new Error('INVALID_STRIPE_EXPIRATION');
  const terminal = ['canceled','incomplete_expired'].includes(s.status);
  const ended = Number.isSafeInteger(s.ended_at) && s.ended_at>0 ? s.ended_at*1000 : now;
  const expires_at = new Date(terminal ? Math.min(seconds*1000,ended,now) : seconds*1000).toISOString();
  const periodStart = item.current_period_start ?? s.current_period_start;
  const trial = s.status === 'trialing';
  if (trial && (!Number.isSafeInteger(s.trial_start) || !p.legacy && (p.tier !== 'pro' || seconds-s.trial_start !== 14*86400))) {
    throw new Error('UNEXPECTED_INTRODUCTORY_TRIAL_TERMS');
  }
  return {registry_id:p.id,provider_key:s.id,lineage_id:s.id,transaction_id:null,
    status:!['active','trialing','canceled','past_due','unpaid','incomplete','incomplete_expired','paused'].includes(s.status)
      ? (()=>{throw new Error('UNKNOWN_STRIPE_STATUS');})() : Date.parse(expires_at)>now && ['active','trialing'].includes(s.status) ? s.status : 'expired',
    started_at:new Date(s.start_date*1000).toISOString(), expires_at, trial_ends_at:trial ? expires_at : null,
    ...(Number.isSafeInteger(periodStart) && periodStart >= s.start_date && periodStart < seconds
      ? {period_started_at:new Date(periodStart*1000).toISOString()} : {}),
    ...(s.status === 'past_due' ? {billing_retry:true} : {}),
    will_renew:s.status === 'past_due' && !s.cancel_at_period_end && !s.cancel_at ? null
      : !['canceled','unpaid','incomplete_expired'].includes(s.status) && !s.cancel_at_period_end && !s.cancel_at,
    price_amount:Number.isFinite(item.price.unit_amount) ? item.price.unit_amount : null,price_unit:'minor',
    currency:typeof item.price.currency === 'string' ? item.price.currency.toUpperCase() : null};
}

export async function verifyStripe2027Signature(body: string, header: string, secret: string, now = Date.now()) {
  const parts = header.split(',').map(x=>x.trim());
  const times = parts.filter(x=>x.startsWith('t='));
  if (!secret || times.length !== 1 || !/^t=\d+$/.test(times[0])) return false;
  const t = Number(times[0].slice(2));
  if (!Number.isSafeInteger(t) || Math.abs(now/1000-t)>300) return false;
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest = await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(t+'.'+body));
  const expected = [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
  return parts.filter(x=>/^v1=[a-f0-9]{64}$/.test(x)).some(x=>{
    const actual=x.slice(3); let difference=0; for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^actual.charCodeAt(i);
    return difference===0;
  });
}
