import { trackEvent } from '@/lib/analytics';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { safeBack } from '@/lib/safeBack';
import { supabase, supabaseUrl } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import { clearPendingPlan, selectRookie } from '@/lib/membership';
import { hideExternalPayments, isNativeApp } from '@/lib/paymentVisibility';
import PlanSelection from '@/components/PlanSelection';
import AuthModal from '@/components/AuthModal';
import TestSubscriptionGate from '@/components/TestSubscriptionGate';
import NativeSubscriptionControls from '@/components/NativeSubscriptionControls';
import { NativeUpgradeContext } from '@/contexts/NativeUpgradeContext';
import { canUseAppleReviewBilling } from '@/lib/appleReviewBilling';
import AppleReviewSubscriptions from '@/components/AppleReviewSubscriptions';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';

function NativeUpgradeRoute({ goBack, autoOpen }: { goBack: () => void; autoOpen: boolean }) {
  const openUpgrade = useContext(NativeUpgradeContext);
  const attempted = useRef(false);
  useEffect(() => {
    if (autoOpen && openUpgrade && !attempted.current) {
      attempted.current = true;
      openUpgrade();
    }
  }, [autoOpen, openUpgrade]);
  return <section className="mx-auto max-w-md space-y-4 p-6 text-center">
    <h1 className="text-xl font-bold">Store subscriptions</h1>
    <button className="rounded-xl bg-[#007CA8] px-4 py-3 font-semibold text-white" onClick={event => openUpgrade?.(event.timeStamp)}>Open store subscriptions</button>
    <button className="block mx-auto text-sm underline" onClick={goBack}>Back to app</button>
  </section>;
}

const Upgrade: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const analyticsOpened = useRef(false);
  useEffect(() => {
    if (analyticsOpened.current) return;
    analyticsOpened.current = true;
    trackEvent('upgrade_viewed');
  }, []);
  const [user, setUser] = useState<User | null>(null);
  const [reviewUser, setReviewUser] = useState<string | null>(null);
  const reviewRequested = params.get('appleReview') === '1';
  const release = useRelease2027Controls(user?.id ?? null);
  const phase2027 = import.meta.env.ONLYFAST_2027_RELEASE || (import.meta.env.ONLYFAST_2027_PREVIEW && supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co') || release.offering_selection;
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const userId = user?.id;
  useEffect(() => {
    let alive = true;
    setReviewUser(null);
    if (reviewRequested && userId) {
      void canUseAppleReviewBilling(userId).then(granted => {
        if (alive && granted) setReviewUser(userId);
      });
    }
    return () => { alive = false; };
  }, [reviewRequested, userId]);
  useEffect(() => {
    let active = true;
    let revision = 0;
    clearPendingPlan();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      revision++;
      setUser(session?.user ?? null); setLoadingAuth(false);
      if (session?.user) setAuthModalOpen(false);
    });
    const initial = revision;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && initial === revision) { setUser(data.session?.user ?? null); setLoadingAuth(false); }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  // Preference only: never overwrite billing, promo or admin authorization.
  const continueFree = async () => {
    if (!user) return;
    if (phase2027) { navigate('/app', { replace: true }); return; }
    if (await selectRookie(user.id)) navigate('/', { replace: true });
  };

  if (loadingAuth) return <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7]">Loading…</div>;
  if (!user) return <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4 text-center">
    {!phase2027 && <img src="/onlyfast-logo.png" alt="OnlyFast" className="h-12 mb-5" />}
    <h1 className="text-3xl font-extrabold text-[#1A1B23]">{phase2027 ? 'Sign in or create an account' : 'Sign in to choose your plan'}</h1>
    <p className="text-[#6B7280] my-4">{phase2027 ? 'Explore Sportsman, Pro and Factory. Sign in to view your existing access.' : isNativeApp ? 'Sign in to view your subscription options.' : 'Choose Teams, Pro, or Rookie for free.'}</p>
    <button onClick={() => setAuthModalOpen(true)} className="bg-[#00A8E8] text-white px-6 py-3 rounded-xl font-semibold">Sign in / Register</button>
    <button onClick={() => safeBack(navigate)} className="mt-4 text-[#6B7280]">Back to app</button>
    <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    {phase2027 && <div className="mt-6 w-full max-w-6xl text-left"><PlanSelection onComplete={() => {}} /></div>}
  </div>;

  if (isNativeApp) {
    const goBack = () => safeBack(navigate);
    if (reviewRequested) return <main className="membership-page min-h-screen bg-[#F5F5F7]">
      {reviewUser === user.id ? <AppleReviewSubscriptions key={user.id} userId={user.id} onBack={goBack} />
        : <button className="m-6 text-sm underline" onClick={goBack}>Back to app</button>}
    </main>;
    if (phase2027) return <main className="membership-page min-h-screen bg-[#F5F5F7]">
      <PlanSelection key={user.id} userId={user.id} onComplete={continueFree} onBack={goBack} />
    </main>;
    return <main className="membership-page min-h-screen bg-[#F5F5F7]">
      {params.get('testPlans') === '1'
        ? <TestSubscriptionGate key={user.id} userId={user.id} onContinue={() => navigate('/', { replace: true })} onBack={goBack}>
          <NativeUpgradeRoute goBack={goBack} autoOpen={false} />
        </TestSubscriptionGate>
        : <NativeUpgradeRoute key={user.id} goBack={goBack} autoOpen />}
    </main>;
  }

  return <main className="membership-page min-h-screen bg-[#F5F5F7]">
    <div className="max-w-6xl mx-auto">
      <PlanSelection key={user.id} userId={user.id} allowWebCheckout onComplete={continueFree} onPaidComplete={() => navigate('/', { replace: true })} onBack={() => safeBack(navigate)} />
      {hideExternalPayments && !phase2027 && <div className="max-w-xl mx-auto mt-6 rounded-xl bg-white border p-4">
        <NativeSubscriptionControls key={user.id} userId={user.id} hidePurchase />
      </div>}
    </div>
  </main>;
};
export default Upgrade;
