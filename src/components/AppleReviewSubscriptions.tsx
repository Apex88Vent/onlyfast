import { useEffect, useRef, useState } from 'react';
import { canUseAppleReviewBilling, NATIVE_2027_PACKAGES } from '@/lib/appleReviewBilling';
import { nativePurchases, nativePurchasesEnabled } from '@/lib/nativePurchases';
import { NativePurchaseError } from '@/lib/nativePurchaseController';
import { supabase } from '@/lib/supabase';

const tiers = { rookie: 'Rookie', sportsman: 'Sportsman', pro: 'Pro', factory: 'Factory' };
type VerifiedSubscription = { tier: keyof typeof tiers; status: string | null; expires_at: string | null };
type Action = 'purchase' | 'restore' | 'refresh';
const button = 'min-h-11 rounded-xl border border-[#007DAE] px-4 py-3 font-semibold text-[#007DAE] disabled:opacity-60';

export default function AppleReviewSubscriptions({ userId, onBack }: { userId: string; onBack: () => void }) {
  const [subscription, setSubscription] = useState<VerifiedSubscription | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [canBuy, setCanBuy] = useState(false);
  const running = useRef(false);
  const active = useRef(false);
  const pendingKey = 'onlyfast-apple-review-purchase-pending:' + userId;

  async function perform(action: Action) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    let accountChanged = false;
    const auth = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) accountChanged = true;
    }).data.subscription;
    async function authorize() {
      if (accountChanged || !active.current || !nativePurchasesEnabled || !await canUseAppleReviewBilling(userId) ||
          accountChanged || !active.current) throw new Error('Apple App Review access is unavailable.');
    }
    async function verify() {
      await authorize();
      const { data, error } = await supabase.functions.invoke('billing-2027-apple-review', { body: {} });
      if (accountChanged || !active.current) throw new Error('The signed-in account changed.');
      const state = data?.subscription;
      if (error || state?.user_id !== userId || state?.version !== 1 ||
          !Object.prototype.hasOwnProperty.call(tiers, state.tier)) {
        throw new Error('OnlyFast could not verify store access. Use Verify store access before retrying.');
      }
      if (state.provider === 'revenuecat') localStorage.removeItem(pendingKey);
      setSubscription(state);
      setCanBuy(state.provider === null && localStorage.getItem(pendingKey) !== 'true');
      return state.provider === 'revenuecat';
    }
    try {
      const paid = await verify();
      if (action === 'refresh') return;
      if (action === 'purchase' && (paid || localStorage.getItem(pendingKey) === 'true')) {
        setNotice(paid ? 'Your store subscription is active.' : 'A purchase is awaiting verification. Use Verify store access.');
        return;
      }
      await nativePurchases.setUser(userId);
      await nativePurchases.run(userId, action, {
        packages: NATIVE_2027_PACKAGES,
        beforeStoreAction: async () => {
          await authorize();
          if (action === 'purchase') {
            localStorage.setItem(pendingKey, 'true');
            setCanBuy(false);
          }
        },
      });
      const verified = await verify();
      setNotice(verified ? 'OnlyFast verified your App Store subscription.' :
        action === 'restore' ? 'No active App Store subscription was found for this account.' :
          'The App Store purchase is awaiting verification. Use Verify store access.');
    } catch (error) {
      if (active.current && !accountChanged) {
        if (action === 'purchase' && error instanceof NativePurchaseError && error.cancelled) {
          localStorage.removeItem(pendingKey);
          setCanBuy(true);
        }
        setNotice(error instanceof Error ? error.message : 'The store request could not be completed.');
      }
    } finally {
      auth.unsubscribe();
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  useEffect(() => {
    active.current = true;
    void perform('refresh');
    return () => { active.current = false; };
  }, []);

  return <section className="mx-auto max-w-md space-y-4 p-6">
    <h1 className="text-xl font-bold">Store subscriptions</h1>
    <p>App Review uses Apple’s sandbox for the OnlyFast 2027 plans.</p>
    {subscription && <p>Current membership: <strong>{tiers[subscription.tier]}</strong>
      {subscription.status === 'trialing' && ' · App Store trial'}</p>}
    {subscription?.expires_at && <p>Store access through {new Date(subscription.expires_at).toLocaleString()}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="grid gap-3">
      <button className={button} disabled={busy || !canBuy} onClick={() => void perform('purchase')}>Open store subscriptions</button>
      <button className={button} disabled={busy} onClick={() => void perform('restore')}>Restore purchases</button>
      <button className={button} disabled={busy} onClick={() => void perform('refresh')}>Verify store access</button>
      <button className="text-sm underline" onClick={onBack}>Back to app</button>
    </div>
  </section>;
}
