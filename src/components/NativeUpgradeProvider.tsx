import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useNavigate } from 'react-router-dom';
import { loadNativeSubscriptionStatus, runNativeStoreAction } from '@/hooks/useNativeSubscription';
import { isNativeApp } from '@/lib/paymentVisibility';
import { nativePurchasesEnabled, syncNativeSubscription } from '@/lib/nativePurchases';
import { NativePurchaseError } from '@/lib/nativePurchaseController';
import { nativePaywallFailure, startNativePaywallTiming } from '@/lib/nativePaywallTiming';
import { nativePlatform, nativeSubscriptionManagementUrl } from '@/lib/nativeEnvironment';
import { nativeAds } from '@/lib/nativeAds';
import { supabase } from '@/lib/supabase';
import { APPLE_REVIEW_PATH, canUseAppleReviewBilling } from '@/lib/appleReviewBilling';

import { NativeUpgradeContext } from '@/contexts/NativeUpgradeContext';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';

type Feedback = {
  message: string;
  retry?: () => void;
  managementUrl?: string | null;
};

export default function NativeUpgradeProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const release = useRelease2027Controls();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const open = busy || !!feedback;
  useLayoutEffect(() => { if (open) return nativeAds.suspend(); }, [open]);

  const confirm = useCallback(async function confirmPurchase(userId: string, timing?: ReturnType<typeof startNativePaywallTiming>) {
    try {
      timing?.mark('verification-request');
      await syncNativeSubscription(userId);
      const status = await loadNativeSubscriptionStatus(userId);
      timing?.mark('verification-response');
      timing?.finish('success');
      setFeedback({ message: status.isPaid ? 'Your subscription is active.' : 'No active subscription is confirmed yet. Refresh your subscription in Settings.' });
    } catch {
      timing?.finish('failed');
      setFeedback({
        message: 'OnlyFast could not confirm store access yet. Try refreshing your subscription.',
        retry: () => {
          if (pending.current) return;
          pending.current = true;
          setBusy(true); setFeedback(null);
          void confirmPurchase(userId).finally(() => { pending.current = false; setBusy(false); });
        },
      });
    }
  }, []);

  const launch = useCallback(async function launchPaywall(tapTime?: number) {
    if (import.meta.env.ONLYFAST_2027_RELEASE || release.offering_selection) { navigate('/pricing'); return; }
    if (pending.current) return;
    const timing = startNativePaywallTiming(tapTime);
    pending.current = true;
    setBusy(true); setFeedback(null);
    try {
      timing?.mark('membership-request');
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) {
        timing?.finish('blocked');
        navigate('/pricing');
        return;
      }
      if (await canUseAppleReviewBilling(userId)) {
        timing?.finish('blocked');
        navigate(APPLE_REVIEW_PATH);
        return;
      }
      const account = await loadNativeSubscriptionStatus(userId);
      timing?.mark('membership-response');
      if (account.testTier) {
        timing?.finish('blocked');
        navigate('/pricing?testPlans=1');
        return;
      }
      if (account.isPaid) {
        timing?.finish('blocked');
        const store = account.row?.subscription_source === 'revenuecat' ? account.row.revenuecat_store || 'unknown' : null;
        setFeedback({
          message: account.row?.subscription_source === 'stripe'
            ? `Your ${account.label} membership is active. Open OnlyFast account Settings in a browser to manage it.`
            : `Your ${account.label} access is active. You can review your membership in Settings.`,
          managementUrl: store ? nativeSubscriptionManagementUrl(nativePlatform(navigator.userAgent, navigator.maxTouchPoints), store) : null,
        });
        return;
      }
      if (!nativePurchasesEnabled) {
        timing?.finish('unavailable');
        setFeedback({ message: 'Store subscriptions are unavailable in this build. You can continue using OnlyFast or refresh an existing subscription in Settings.' });
        return;
      }
      await runNativeStoreAction(userId, 'purchase', undefined, timing?.mark);
      await confirm(userId, timing);
    } catch (error) {
      if (error instanceof NativePurchaseError && error.cancelled) {
        timing?.finish('cancelled');
        return;
      }
      if (error instanceof NativePurchaseError && error.pending) {
        timing?.finish('pending');
        setFeedback({ message: error.message });
        return;
      }
      timing?.finish(nativePaywallFailure(error));
      setFeedback({
        message: error instanceof Error && /please (?:update|close and reopen)/i.test(error.message)
          ? error.message : 'Could not open store subscriptions. Check your connection and try again.',
        retry: () => { void launchPaywall(); },
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [confirm, navigate, release.offering_selection]);

  return <NativeUpgradeContext.Provider value={isNativeApp ? launch : null}>
    {children}
    {open && <Dialog.Root open onOpenChange={next => { if (!next && !pending.current) setFeedback(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl bg-white p-6 text-[#1A1B23] shadow-xl"
          onEscapeKeyDown={event => { if (pending.current) event.preventDefault(); }}
          onInteractOutside={event => { if (pending.current) event.preventDefault(); }}>
          <Dialog.Title className="text-lg font-bold">Store subscriptions</Dialog.Title>
          <Dialog.Description role="status" aria-live="polite" className="text-sm text-[#4B5563]">
            {busy ? 'Opening store subscriptions…' : feedback?.message}
          </Dialog.Description>
          {!busy && <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
            {feedback?.retry && <button className="text-[#007CA8] underline" onClick={feedback.retry}>Try again</button>}
            {feedback?.managementUrl && <a className="text-[#007CA8] underline" target="_blank" rel="noopener noreferrer" href={feedback.managementUrl}>Manage store subscription</a>}
            <Dialog.Close className="rounded-md border border-[#E5E7EB] px-3 py-2">Close</Dialog.Close>
          </div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>}
  </NativeUpgradeContext.Provider>;
}
