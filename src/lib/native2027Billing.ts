import { supabase } from './supabase';
import { identifyNative2027BillingUser, isNative2027BillingQa, nativePurchases, nativePurchasesEnabled } from './nativePurchases';
import { isMedianUserAgent } from './nativeEnvironment';
import { NativePurchaseError } from './nativePurchaseController';
import { fetchUserSubscription, isActivePaidRow } from './subscription';
import { hasBilling2027ProviderSubscription } from './billing2027State';
import { NATIVE_2027_PACKAGE_IDS, type Native2027PackageId } from './subscription2027Catalog';
import { reconcileNative2027, requireProductionStoreAction, type Billing2027Status } from './subscription2027Billing';

export type Native2027BillingAction = 'purchase' | 'restore' | 'refresh';
type Result = { message: string; verified: boolean; pending?: boolean };
let inFlight = false;

const pendingKey = (uid: string) => import.meta.env.ONLYFAST_2027_RELEASE
  ? `onlyfast-2027-native-pending:${uid}` : `onlyfast-2027-native-qa-pending:${uid}`;
function native2027BillingPending(uid: string) {
  try { return localStorage.getItem(pendingKey(uid)) === 'true'; }
  catch { return true; }
}

export async function runNative2027Billing(uid: string, action: Native2027BillingAction, selectedPackage?: Native2027PackageId,
  observe?: (stage: import('./nativePurchaseController').NativePaywallStage | 'verification-error') => void): Promise<Result> {
  // Median does not report the offering ID. Require the complete package set.
  const packages = Object.values(NATIVE_2027_PACKAGE_IDS);
  const production = import.meta.env.ONLYFAST_2027_RELEASE === true && nativePurchasesEnabled && isMedianUserAgent(navigator.userAgent);
  if (!production && !isNative2027BillingQa()) throw new Error('Open the signed OnlyFast 2027 app.');
  if (inFlight) throw new Error('A store request is already in progress.');
  inFlight = true;
  let changedAccount = false;
  let stop: (() => void) | undefined;
  const assertAccount = () => {
    if (changedAccount || (!production && !isNative2027BillingQa())) throw new Error('Your account or store environment changed. Refresh before retrying.');
  };
  const waiting = 'Store access is awaiting server confirmation. Use Verify store access before trying another store action.';
  const reconcile = async () => {
    assertAccount();
    const state = await reconcileNative2027(uid);
    assertAccount();
    return state;
  };
  const confirm = (state: Billing2027Status): Result => {
    if (state.provider === 'revenuecat' && hasBilling2027ProviderSubscription(state)) {
      localStorage.removeItem(pendingKey(uid));
      return { message: 'OnlyFast verified your store membership.', verified: true };
    }
    if (native2027BillingPending(uid)) return { message: waiting, verified: false, pending: true };
    return { message: 'OnlyFast found no active store subscription for this account.', verified: true };
  };

  try {
    const subscription = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== uid) changedAccount = true;
    }).data.subscription;
    stop = () => subscription.unsubscribe();
    if (production) {
      await requireProductionStoreAction(uid, action);
      assertAccount();
    }

    // Existing Phase 3F sync checks the authenticated synthetic allowlist and
    // provider isolation before it reads RevenueCat. Never open SDK actions
    // if that preflight or the subsequent account verification fails.
    if (action === 'refresh') return confirm(await reconcile());
    if (action === 'purchase') {
      if (!selectedPackage || !packages.includes(selectedPackage)) throw new Error('Select an available plan before continuing.');
      if (native2027BillingPending(uid)) return { message: waiting, verified: false, pending: true };
    }
    const prior = await reconcile();
    if (action === 'purchase' && (hasBilling2027ProviderSubscription(prior) || isActivePaidRow(await fetchUserSubscription(uid)))) {
      assertAccount();
      return { message: 'This account already has a subscription. Use its original provider to manage or change the plan.', verified: true };
    }
    assertAccount();
    await (production ? nativePurchases.setUser(uid) : identifyNative2027BillingUser(uid));
    assertAccount();

    try {
      const beforeStoreAction = async () => {
        if (production) await requireProductionStoreAction(uid, action);
        assertAccount();
        // Keep duplicate checkout blocked if the page is reloaded or native
        // completion occurs before RevenueCat's verification is available.
        if (action === 'purchase') localStorage.setItem(pendingKey(uid), 'true');
      };
      if (production && action === 'restore') {
        await beforeStoreAction();
        await nativePurchases.run(uid, action);
      } else {
        await nativePurchases.run(uid, action, { packages, selectedPackage, beforeStoreAction },
          observe && (stage => { try { observe(stage); } catch { /* Diagnostics cannot stop a purchase. */ } }));
      }
    } catch (error) {
      assertAccount();
      if (error instanceof NativePurchaseError) {
        if (error.pending) return { message: `The store payment is pending. ${waiting}`, verified: false, pending: true };
        if (action === 'purchase') localStorage.removeItem(pendingKey(uid));
        if (error.cancelled) return { message: 'Store action canceled.', verified: false };
      }
      throw error;
    }

    try { return confirm(await reconcile()); }
    catch {
      assertAccount();
      try { observe?.('verification-error'); } catch { /* Keep pending result. */ }
      return { message: waiting, verified: false, pending: true };
    }
  } finally {
    stop?.();
    inFlight = false;
  }
}
