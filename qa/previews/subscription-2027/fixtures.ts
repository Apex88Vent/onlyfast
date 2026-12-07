// Explicit local fixtures for Phase 4A UI review. No provider, hosted database or real account.
import { useSyncExternalStore } from 'react';
const ownerA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ownerB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const listeners = new Set<() => void>();
const authListeners = new Set<(event: string, session: ReturnType<typeof session>) => void>();
export const calls: { name: string; [key: string]: unknown }[] = [];
export let isNativeApp = false;
export const hideExternalPayments = true;
export const isMedianIOSApp = false;
export const nativeBillingMessage = 'Manage billing with your original provider.';
export let currentId = ownerA;
export let stateName = 'sportsman';
let version = 0;
let access = { tier: 'sportsman', selection_required: false, active_class: 'Dwarf Cars' };
let billing = makeBilling();
let legacy: Record<string, unknown> | null = null;
function makeBilling() {
  return { version: 1, user_id: currentId, server_now: '2027-01-25T20:00:00Z', tier: 'sportsman', valid_until: null as string | null, provider: null as string | null, store: null as string | null, interval: null as string | null, status: null as string | null, expires_at: null as string | null, trial_ends_at: null as string | null, will_renew: null as boolean | null, promo_claimed_at: null as string | null, promo_expires_at: null as string | null, claim_window_start: '2027-01-01T08:00:00Z', claim_window_end: '2027-01-31T08:00:00Z', claim_eligible: false, grandfathered: false, protection_status: null as string | null, protection_ends_at: null as string | null };
}
export const user = () => ({ id: currentId, email: 'synthetic@onlyfast.invalid', user_metadata: {} });
const session = () => currentId ? { user: user(), access_token: 'synthetic-token-' + currentId } : null;
function publish(auth = false) { version++; if (auth) authListeners.forEach(fn => fn('SIGNED_IN', session())); listeners.forEach(fn => fn()); window.dispatchEvent(new Event('membership-updated')); }
export function useFixture() { return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, () => version); }
export function setState(name: string) {
  stateName = name; if (!currentId && name !== 'signedout') currentId = ownerA;
  billing = makeBilling(); legacy = null; access = { tier: 'sportsman', selection_required: false, active_class: 'Dwarf Cars' };
  if (['pro', 'factory', 'legacypro', 'legacyteams', 'trial', 'grandfathered', 'classrequired'].includes(name)) {
    billing.tier = name === 'factory' ? 'factory' : name === 'legacyteams' ? 'team' : 'pro';
    billing.provider = 'revenuecat'; billing.store = 'app_store'; billing.interval = 'month'; billing.status = 'active';
    billing.expires_at = '2027-02-25T20:00:00Z'; billing.valid_until = billing.expires_at; billing.will_renew = true;
    access.tier = billing.tier;
  }
  if (name === 'legacypro' || name === 'legacyteams') legacy = { user_id: currentId, plan: name === 'legacyteams' ? 'teams' : 'pro', status: 'active', subscription_source: 'revenuecat', revenuecat_store: 'app_store', stripe_customer_id: null, stripe_subscription_id: null, stripe_price_id: null, stripe_checkout_session_id: null };
  if (name === 'rookieeligible' || name === 'rookieineligible') { billing.tier = 'rookie'; billing.claim_eligible = name === 'rookieeligible'; }
  if (name === 'expired') { billing.tier = 'unsubscribed'; access.tier = 'unsubscribed'; }
  if (name === 'trial') { billing.interval = 'year'; billing.status = 'trialing'; billing.trial_ends_at = '2027-02-08T20:00:00Z'; billing.expires_at = billing.trial_ends_at; billing.valid_until = billing.expires_at; billing.will_renew = false; }
  if (name === 'grandfathered') { billing.grandfathered = true; billing.protection_status = 'protected'; billing.protection_ends_at = '2028-01-01T08:00:00Z'; }
  if (name === 'classrequired') access.selection_required = true;
  if (name === 'signedout') currentId = '';
  publish(true);
}
export function switchUser() { currentId = currentId === ownerA ? ownerB : ownerA; setState(stateName === 'signedout' ? 'sportsman' : stateName); }
export function setNative(value: boolean) { isNativeApp = value; publish(); }
export const supabaseUrl = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
export const supabaseKey = 'synthetic-local-only';
export const supabase = {
  auth: {
    getSession: async () => ({ data: { session: session() }, error: null }),
    getUser: async () => ({ data: { user: currentId ? user() : null }, error: null }),
    onAuthStateChange: (fn: (event: string, value: ReturnType<typeof session>) => void) => { authListeners.add(fn); return { data: { subscription: { unsubscribe: () => authListeners.delete(fn) } } }; },
  },
  rpc: async (name: string) => {
    calls.push({ name, userId: currentId });
    if (stateName === 'unavailable') return { data: null, error: { message: 'Synthetic unavailable contract' } };
    if (name === 'get_onlyfast_2027_billing_status') return { data: structuredClone(billing), error: null };
    if (name === 'get_onlyfast_2027_account_access') return { data: structuredClone(access), error: null };
    throw Error('Unexpected RPC in isolated Phase 4A preview: ' + name);
  },
  functions: { invoke: async (name: string, options: { headers: { Authorization: string }; body: object }) => {
    if (name !== 'claim-2027-sportsman-trial' || options.headers.Authorization !== 'Bearer synthetic-token-' + currentId || !billing.claim_eligible) throw Error('Unexpected local fixture action');
    calls.push({ name, userId: currentId }); billing = { ...billing, tier: 'sportsman', claim_eligible: false, promo_claimed_at: billing.server_now, promo_expires_at: '2027-02-24T20:00:00Z', valid_until: '2027-02-24T20:00:00Z' };
    return { data: { claim: true }, error: null };
  } },
};
export const fetchUserSubscription = async (id: string) => { if (id !== currentId) throw Error('Synthetic account changed'); return structuredClone(legacy); };
export const syncMembershipFromSubscription = async () => { calls.push({ name: 'membership-read' }); publish(); };
export const deriveAccountStatus = () => { throw Error('Legacy account display must not mount'); };
export async function changeActiveClass(car: string, expected: string) { if (expected !== currentId || !access.selection_required) throw Error('Synthetic class selection rejected'); calls.push({ name: 'change-class', car }); access = { ...access, active_class: car, selection_required: false }; return { active_class: car }; }
export const trackEvent = () => {};
export const trackScreen = () => {};
export const enterAnalyticsScreen = () => () => {};
export const NATIVE_ADS_ROLLOUT_USER_ID = 'no-real-account';
export const nativeAds = { suspend: () => () => {}, canViewDiagnostics: () => false };
export const useBetaFeatures = () => ({ hasBetaFeature: () => false, isBetaTester: false, betaFeaturesEnabled: false, enabledFeatures: [], testerKind: null });
Object.assign(window, { __phase4a: { calls, setState, switchUser, setNative } });
