import { supabase } from './supabase';
import { identifyNative2027BillingUser, isNative2027BillingQa, nativePurchases } from './nativePurchases';
import { NativePurchaseError } from './nativePurchaseController';
import { fetchUserSubscription, isActivePaidRow } from './subscription';
import { reconcileNative2027, type Billing2027Status } from './subscription2027Billing';

// Median returns the packages of the customer's current offering, without its
// offering ID. The legacy monthly package overlaps, so require the full set.
const packages = ['$rc_custom_sportsman_monthly', '$rc_monthly', '$rc_annual', '$rc_custom_factory_monthly'];
export type Native2027BillingAction = 'purchase' | 'restore' | 'refresh';
type Result = { message: string; verified: boolean };
let inFlight = false;

const pendingKey = (uid: string) => `onlyfast-2027-native-qa-pending:${uid}`;
function native2027BillingPending(uid: string) {
  try { return localStorage.getItem(pendingKey(uid)) === 'true'; }
  catch { return true; }
}

function hasProviderSubscription(state: Billing2027Status) {
  return Boolean(state.provider && ['active', 'trialing', 'grace'].includes(state.status ?? '') &&
    state.expires_at && Date.parse(state.expires_at) > Date.parse(state.server_now));
}

export async function runNative2027Billing(uid: string, action: Native2027BillingAction): Promise<Result> {
  if (!isNative2027BillingQa()) throw new Error('Open the signed OnlyFast 2027 native QA build.');
  if (inFlight) throw new Error('A sandbox store request is already in progress.');
  inFlight = true;
  let changedAccount = false;
  let stop: (() => void) | undefined;
  const assertAccount = () => {
    if (changedAccount || !isNative2027BillingQa()) throw new Error('Your account or QA environment changed. Refresh before retrying.');
  };
  const waiting = 'Store access is awaiting server confirmation. Use Verify store access before trying another store action.';
  const reconcile = async () => {
    assertAccount();
    const state = await reconcileNative2027(uid);
    assertAccount();
    return state;
  };
  const confirm = (state: Billing2027Status): Result => {
    if (state.provider === 'revenuecat' && hasProviderSubscription(state)) {
      localStorage.removeItem(pendingKey(uid));
      return { message: 'OnlyFast verified your store membership.', verified: true };
    }
    return { message: native2027BillingPending(uid) ? waiting : 'OnlyFast found no active store subscription for this account.', verified: true };
  };

  try {
    const subscription = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== uid) changedAccount = true;
    }).data.subscription;
    stop = () => subscription.unsubscribe();

    // Existing Phase 3F sync checks the authenticated synthetic allowlist and
    // provider isolation before it reads RevenueCat. Never open SDK actions
    // if that preflight or the subsequent account verification fails.
    if (action === 'refresh') return confirm(await reconcile());
    if (native2027BillingPending(uid)) return { message: waiting, verified: false };
    const prior = await reconcile();
    if (action === 'purchase' && (hasProviderSubscription(prior) || isActivePaidRow(await fetchUserSubscription(uid)))) {
      assertAccount();
      return { message: 'This account already has a subscription. Use its original provider to manage or change the plan.', verified: true };
    }
    assertAccount();
    await identifyNative2027BillingUser(uid);
    assertAccount();

    try {
      await nativePurchases.run(uid, action, { packages, beforeStoreAction: () => {
        assertAccount();
        // Keep duplicate checkout blocked if the page is reloaded or native
        // completion occurs before RevenueCat's verification is available.
        localStorage.setItem(pendingKey(uid), 'true');
      } });
    } catch (error) {
      assertAccount();
      if (error instanceof NativePurchaseError) {
        if (error.pending) return { message: `The sandbox payment is pending. ${waiting}`, verified: false };
        localStorage.removeItem(pendingKey(uid));
        if (error.cancelled) return { message: 'Store action canceled.', verified: false };
      }
      throw error;
    }

    try { return confirm(await reconcile()); }
    catch { assertAccount(); return { message: waiting, verified: false }; }
  } finally {
    stop?.();
    inFlight = false;
  }
}
