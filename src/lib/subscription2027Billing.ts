import { supabase, supabaseUrl } from './supabase';
import { verifyBilling2027Status } from './billing2027State';
import { fetchUserSubscription } from './subscription';
import type { TestingAccountAccess } from '@/hooks/useTestingAccountAccess';
export { type Billing2027Status } from './billing2027State';
export function requireTestingBillingClient() {
  if(import.meta.env.ONLYFAST_2027_PREVIEW!==true||supabaseUrl!=='https://mfzajhnfonrfuiwxgvhe.supabase.co')throw new Error('Subscription preparation requires the isolated testing project.');
}
async function verifySession(uid:string) {
  const r=await supabase.auth.getUser();
  if(r.error||r.data.user?.id!==uid)throw new Error('Your account changed. Please refresh.');
}

async function billingActionSession(uid: string) {
  requireTestingBillingClient();
  await verifySession(uid);
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || session?.user.id !== uid || !session.access_token) throw new Error('Your account changed. Please refresh.');
  return session;
}
export async function readBilling2027(uid:string) {
  requireTestingBillingClient();await verifySession(uid);
  const r=await supabase.rpc('get_onlyfast_2027_billing_status');
  await verifySession(uid);
  if(r.error)throw new Error('Subscription status could not be verified. Refresh to retry; your existing billing has not changed.');
  return verifyBilling2027Status(uid,r.data);
}

/** Read-only presentation bundle, bound to the same authenticated account before and after IO. */
export async function readSubscription2027Account(uid: string) {
  requireTestingBillingClient(); await verifySession(uid);
  const [billing, legacy, result] = await Promise.all([
    readBilling2027(uid), fetchUserSubscription(uid), supabase.rpc('get_onlyfast_2027_account_access'),
  ]);
  await verifySession(uid);
  const access = result.data as TestingAccountAccess | null;
  if (result.error || !access || typeof access.selection_required !== 'boolean' || (access.active_class !== null && typeof access.active_class !== 'string') ||
      (legacy && legacy.user_id !== uid)) throw new Error('Account access could not be verified. Refresh to retry.');
  return { billing, legacy, access: { ...access, active_class: access.active_class || '' } };
}
export async function claimSportsman2027(uid:string) {
  const session = await billingActionSession(uid);
  // No UID, plan, clock, receipt, eligibility or payment data is sent in the body.
  // Bind the mutation to its initiating account even if SDK identity changes during IO.
  const r=await supabase.functions.invoke('claim-2027-sportsman-trial',{body:{},headers:{Authorization:'Bearer '+session.access_token}});
  await verifySession(uid);
  if(r.error)throw new Error('The Sportsman promotion could not be confirmed. Refresh before retrying.');
  return readBilling2027(uid);
}
export async function reconcileNative2027(uid:string) {
  const session = await billingActionSession(uid);
  const r=await supabase.functions.invoke('billing-2027-sync',{body:{},headers:{Authorization:'Bearer '+session.access_token}});
  await verifySession(uid);
  if(r.error)throw new Error('The store subscription could not be verified. No new access was confirmed.');
  return verifyBilling2027Status(uid,r.data?.subscription);
}
