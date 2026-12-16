import React, { useEffect, useRef, useState } from 'react';
import { PLANS_2027, subscription2027Price, subscription2027TierName, type Tier2027 } from '@/lib/subscription2027Catalog';
import { Billing2027RequestGuard, billing2027ClaimAvailable, billing2027TierAt, type Billing2027Status } from '@/lib/billing2027State';
import { readSubscription2027Account, claimSportsman2027 } from '@/lib/subscription2027Billing';
import { syncMembershipFromSubscription, type UserSubscriptionRow } from '@/lib/subscription';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { isNativeApp } from '@/lib/paymentVisibility';
import { isNative2027QaContext } from '@/lib/nativeEnvironment';
import type { Native2027BillingAction } from '@/lib/native2027Billing';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';
import { nativePurchasesEnabled } from '@/lib/nativePurchases';
import { isMedianUserAgent } from '@/lib/nativeEnvironment';
import { changeActiveClass } from '@/lib/activeClass';
import { getDisciplineSetupClasses } from '@/lib/setupLibraryAccess';
import type { TestingAccountAccess } from '@/hooks/useTestingAccountAccess';
import MembershipPlanCard from './MembershipPlanCard';
import MembershipComparison from './MembershipComparison';
import './membership-plans.css';

type Account = Awaited<ReturnType<typeof readSubscription2027Account>>;
const actionClass = 'min-h-11 rounded-xl border border-[#007DAE] px-4 py-3 font-semibold text-[#007DAE] disabled:cursor-not-allowed disabled:opacity-60';

export function Subscription2027PlanCards({ initialInterval = 'month', storeAction }: { initialInterval?: 'month' | 'year'; storeAction?: React.ReactNode }) {
  const [interval, setInterval] = useState(initialInterval);
  return <section aria-label="2027 subscription plans" className="space-y-5">
    <header className="space-y-2 text-center">
      <h2 className="text-2xl font-bold text-[#1A1B23]">Choose your 2027 plan</h2>
      <p>Unlock Track Trace Telemetry, unlimited setups, and unlimited Setup Assist with Pro.</p>
      {storeAction ?? <p role="status" className="rounded-xl border bg-white p-3 text-sm text-[#475569]">Testing preview only. Purchases and paid plan changes are unavailable. Viewing plans does not start billing or change your access.</p>}
    </header>
    <div className="membership-plans">
      {PLANS_2027.map(plan => {
        const pro = plan.tier === 'pro';
        const price = subscription2027Price(plan.tier, pro ? interval : 'month');
        return <MembershipPlanCard key={plan.tier} plan={{ ...plan, priceDisplay: price, supportingText: '' }}>
          {pro && <div className="my-3 grid grid-cols-2 gap-2" role="group" aria-label="Pro billing interval">
            <button type="button" aria-pressed={interval === 'month'} onClick={() => setInterval('month')} className={actionClass + (interval === 'month' ? ' bg-[#E1F5FC]' : '')}>Pro monthly</button>
            <button type="button" aria-pressed={interval === 'year'} onClick={() => setInterval('year')} className={actionClass + (interval === 'year' ? ' bg-[#E1F5FC]' : '')}>Pro annual — {subscription2027Price(plan.tier, 'year')}</button>
          </div>}
          {pro ? <p className="my-3 text-sm">14 days free for eligible new subscribers, then {price}. The provider determines eligibility and actual localized pricing before authorization. Selecting an interval here does not claim a trial.</p>
            : <p className="my-3 text-sm">Monthly only. No introductory trial is promised for this plan.</p>}
          <p className="my-3 text-sm">{pro && interval === 'year' ? 'Annual' : 'Monthly'} subscription; renews automatically unless canceled under provider terms. Existing subscribers keep their original provider renewal terms.</p>
          {!storeAction && <button type="button" data-plan-action disabled>Purchases disabled</button>}
        </MembershipPlanCard>;
      })}
    </div>
    <p className="text-sm text-[#475569]">New-plan prices shown in USD. They are not a quote for an existing subscription. Pro and Factory include all additional features in the comparison below. Saved telemetry remains subject to owner and archive permissions.</p>
    <MembershipComparison catalog2027 plans={PLANS_2027} />
  </section>;
}

export function Subscription2027Management({ state, serverNow, legacy = null, nativeContext = false, storeActions }: {
  state: Billing2027Status; serverNow: number; legacy?: UserSubscriptionRow | null; nativeContext?: boolean; storeActions?: React.ReactNode;
}) {
  const tier = billing2027TierAt(state, serverNow);
  const promo = tier !== 'unsubscribed' && !!state.promo_expires_at && Date.parse(state.promo_expires_at) > serverNow;
  const trial = tier !== 'unsubscribed' && !!state.trial_ends_at && Date.parse(state.trial_ends_at) > serverNow;
  const store = state.store || (!state.provider && legacy?.subscription_source === 'revenuecat' ? legacy.revenuecat_store : null);
  const provider = state.provider || (legacy?.subscription_source === 'revenuecat' ? 'revenuecat' : legacy?.stripe_subscription_id ? 'stripe' : null);
  const management = store === 'app_store' ? 'https://apps.apple.com/account/subscriptions' : store === 'play_store' ? 'https://play.google.com/store/account/subscriptions' : null;
  const expiration = state.expires_at || (!state.provider && legacy?.subscription_source === 'revenuecat' ? legacy.revenuecat_expires_at : null);
  return <section aria-label="2027 subscription management" className="min-w-0 space-y-3 rounded-2xl border bg-white p-4 text-[#1A1B23] sm:p-5">
    <h2 className="text-xl font-bold">Subscription management</h2>
    <dl className="grid gap-3 sm:grid-cols-2 [&_dd]:break-words">
      <div className="min-w-0"><dt>Current effective tier</dt><dd className="font-bold text-[#007DAE]">{subscription2027TierName(tier)}</dd></div>
      <div className="min-w-0"><dt>Subscription provider</dt><dd>{provider === 'stripe' ? 'Stripe web' : store === 'app_store' ? 'Apple App Store' : store === 'play_store' ? 'Google Play' : provider === 'revenuecat' ? 'RevenueCat — store not supplied' : 'No verified billing provider'}</dd></div>
      <div><dt>Billing interval</dt><dd>{state.interval === 'year' ? 'Annual' : state.interval === 'month' ? 'Monthly' : 'Not supplied by provider'}</dd></div>
      <div><dt>Access status</dt><dd>{promo ? '30-day Sportsman promotion — no automatic billing' : trial ? 'Provider-authorized introductory trial' : tier === 'unsubscribed' ? 'Historical read-only' : state.status || 'Server-confirmed access'}</dd></div>
    </dl>
    {legacy && ['pro', 'team', 'teams'].includes(legacy.plan || '') && <p className="text-sm">Original provider plan: {legacy.plan === 'pro' ? 'Pro' : 'Teams'}. Your original provider product and subscription are unchanged. Effective access is shown above.</p>}
    {trial && <p>Expected first billing date: {new Date(state.trial_ends_at!).toLocaleString()}. {state.will_renew === false ? 'Renewal is canceled; verified trial access remains until expiration.' : 'Renewal follows the provider authorization and terms.'}</p>}
    {expiration ? <p>Verified {Date.parse(expiration) <= serverNow ? 'expiration' : 'access through'}: {new Date(expiration).toLocaleString()}. {state.will_renew === false ? 'Renewal canceled.' : state.will_renew === true ? 'Auto-renewal is enabled under your provider terms.' : 'Renewal status has not been supplied.'}</p>
      : <p className="text-sm">Renewal or expiration date has not been supplied by the provider. No renewal price is inferred from the new-plan catalog.</p>}
    {promo && <p>Promotional access ends {new Date(state.promo_expires_at!).toLocaleString()}. No payment required; no automatic conversion.</p>}
    {state.grandfathered && state.protection_ends_at && <p>Your existing renewal terms are protected through {new Date(state.protection_ends_at).toLocaleString()}. No automatic price increase is scheduled.</p>}
    {state.grandfathered && !state.protection_ends_at && <p>Your legacy Pro price stays with your original provider while that subscription remains eligible and continuous.</p>}
    {state.protection_status === 'candidate' && <p>Legacy price-protection evidence is awaiting verification. Your billing subscription has not been changed.</p>}
    {state.protection_status === 'review_required' && <p>Legacy renewal price or subscription continuity needs provider review. Current feature access is shown above.</p>}
    {management && <a className="inline-block min-h-11 py-3 font-semibold text-[#007DAE] underline" href={management} target="_blank" rel="noopener noreferrer">Manage or cancel in your original store</a>}
    {provider === 'stripe' && (nativeContext ? <p>Manage your existing web subscription in browser Account Settings through Stripe. External web checkout remains unavailable inside the native app.</p>
      : <p>The existing Stripe billing portal remains the web management pathway. Its testing connection is unavailable in this Preview; no billing portal or checkout is opened here.</p>)}
    {storeActions ?? (nativeContext ? <><button type="button" className={actionClass} disabled>Restore purchases unavailable in testing</button><p className="text-sm">Store restoration will use the existing stock Median controller and server verification when the 2027 integration is available.</p></>
      : provider === 'revenuecat' && <p className="text-sm">Restore store purchases in the OnlyFast app using your original store account. No web Stripe checkout is used to restore a store subscription.</p>)}
    <p className="text-sm">After verified expiration, eligible racing records remain read-only. Your setups and telemetry are not deleted. Sportsman archive contents and restoration require Pro or Factory.</p>
  </section>;
}

export function Subscription2027Changes({ tier }: { tier: string }) {
  const effectiveTier = tier === 'team' ? 'factory' : tier;
  const options = PLANS_2027.filter(plan => plan.tier !== effectiveTier);
  const [selected, setSelected] = useState<Tier2027 | ''>('');
  const target = options.find(plan => plan.tier === selected);
  return <section aria-label="Plan change preparation" className="space-y-3 rounded-2xl border bg-white p-4 sm:p-5">
    <h2 className="text-xl font-bold">Explore a plan change</h2>
    <label className="block font-semibold" htmlFor="subscription-target-plan">Plan to compare</label>
    <select id="subscription-target-plan" value={target?.tier || ''} onChange={event => setSelected(event.target.value as Tier2027 | '')} className="min-h-11 w-full rounded-xl border p-3">
      <option value="">Choose a plan to compare</option>{options.map(plan => <option key={plan.tier} value={plan.tier}>{plan.displayName}</option>)}
    </select>
    {target && <div className="space-y-2" role="status">
      <p>{subscription2027TierName(tier)} to {target.displayName}: no provider change has been requested.</p>
      <p>{target.tier === 'factory' ? 'Factory includes unlimited car classes and all Pro functionality.' : effectiveTier === 'factory' ? 'After your provider confirms the downgrade, select one active car class when the server requires it. Other saved classes and their data are preserved.' : target.tier === 'pro' ? 'Unlock Track Trace Telemetry, unlimited setups, and unlimited Setup Assist with Pro.' : 'Sportsman applies its active-slot limits and 48-hour editing window. New Track Trace recording is locked; eligible saved telemetry remains read-only.'}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">{target.synopsis.map(feature => <li key={feature}>{feature}</li>)}</ul>
      {target.tier === 'sportsman' && <p>Excess saved setups and telemetry are retained under the existing class, archive and editing permissions.</p>}
      <button type="button" disabled className={actionClass}>Plan changes unavailable in testing</button>
    </div>}
    <p className="text-sm">Changes follow your original provider’s verified effective date. No new subscription, price change or downgrade is activated in this Preview.</p>
  </section>;
}

export function Subscription2027ClassSelection({ access, busy, onSelect }: {
  access: TestingAccountAccess; busy: boolean; onSelect: (car: string) => void;
}) {
  const [car, setCar] = useState('');
  if (!access.selection_required) return null;
  const classes = [...new Set([access.active_class, ...(['dirt_oval', 'pavement_oval', 'road_course'] as const).flatMap(category => getDisciplineSetupClasses(category))])].filter(Boolean);
  return <section aria-label="Required active class selection" className="space-y-3 rounded-2xl border-2 border-[#007DAE] bg-white p-4">
    <h2 className="text-xl font-bold">Choose your remaining active car class</h2>
    <p>Your server-confirmed access requires one class selection before editing can resume. Other saved classes, setups and telemetry are preserved.</p>
    <label className="block font-semibold" htmlFor="subscription-active-class">Active car class</label>
    <select id="subscription-active-class" value={car} onChange={event => setCar(event.target.value)} disabled={busy} className="min-h-11 w-full rounded-xl border p-3"><option value="">Select one class</option>{classes.map(value => <option key={value}>{value}</option>)}</select>
    <button type="button" className={actionClass} disabled={busy || !car} onClick={() => onSelect(car)}>{busy ? 'Confirming…' : 'Confirm active class'}</button>
  </section>;
}

export default function Subscription2027Plans({ userId, variant = 'plans', onContinue, onBack }: {
  userId?: string; variant?: 'plans' | 'account'; onContinue?: () => void | Promise<void>; onBack?: () => void;
}) {
  const [loaded, setLoaded] = useState<{ userId: string; account: Account } | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0), [now, setNow] = useState(Date.now());
  const [storeNotice, setStoreNotice] = useState('');
  const guard = useRef(new Billing2027RequestGuard()), pending = useRef<symbol | null>(null), owner = useRef(userId), clock = useRef(0), mounted = useRef(false);
  owner.current = userId;
  const account = loaded && loaded.userId === userId ? loaded.account : null;
  const loadNativeBilling = import.meta.env.ONLYFAST_2027_RELEASE || import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM ? () => import('@/lib/native2027Billing') : null;
  const nativeQa = !!import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM && isNative2027QaContext(import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM,
    import.meta.env.ONLYFAST_2027_NATIVE_QA_ORIGIN, supabaseUrl);
  const release = useRelease2027Controls(userId ?? null);
  const nativeRelease = import.meta.env.ONLYFAST_2027_RELEASE && nativePurchasesEnabled && isMedianUserAgent(navigator.userAgent) && release.offering_selection;
  const restoreAvailable = nativeQa || nativeRelease;
  const purchaseAvailable = nativeQa || (nativeRelease && release.purchase_ui);
  useEffect(() => {
    const requestGuard = guard.current;
    setLoaded(null); setError(''); setStoreNotice(''); setBusy(false); pending.current = null; mounted.current = true;
    let active = true;
    const refresh = async () => {
      const revision = guard.current.begin(userId || null);
      if (!userId) return;
      try {
        const next = await readSubscription2027Account(userId);
        if (!active || !guard.current.current(userId, revision)) return;
        clock.current = Date.parse(next.billing.server_now) - Date.now();
        setNow(Date.now() + clock.current); setLoaded({ userId, account: next }); setError('');
      } catch (reason) {
        if (active && guard.current.current(userId, revision)) { setLoaded(null); setError(reason instanceof Error ? reason.message : 'Subscription status is unavailable.'); }
      }
    };
    void refresh();
    const auth = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== userId) { guard.current.begin(null); setLoaded(null); setStoreNotice(''); setError('Your account changed. Sign in again to check subscription access.'); }
    });
    const focus = () => { if (!pending.current) void refresh(); };
    window.addEventListener('focus', focus); window.addEventListener('membership-updated', focus);
    const timer = setInterval(() => setNow(Date.now() + clock.current), 1000);
    return () => { active = false; mounted.current = false; requestGuard.begin(null); auth.data.subscription.unsubscribe(); clearInterval(timer); window.removeEventListener('focus', focus); window.removeEventListener('membership-updated', focus); };
  }, [userId, retry]);
  const run = async (action: 'claim' | 'continue' | 'class' | Native2027BillingAction, car?: string) => {
    if (!userId || pending.current) return;
    const uid = userId, revision = guard.current.begin(uid);
    const operation = Symbol();
    pending.current = operation; setBusy(true); setError(''); setStoreNotice('');
    let verifiedStoreNotice = '';
    try {
      if (action === 'purchase' || action === 'restore' || action === 'refresh') {
        if (!loadNativeBilling || (action === 'purchase' ? !purchaseAvailable : !restoreAvailable)) return;
        const { runNative2027Billing } = await loadNativeBilling();
        if (!guard.current.current(uid, revision)) return;
        const result = await runNative2027Billing(uid, action);
        if (!guard.current.current(uid, revision)) return;
        if (!result.verified) { setStoreNotice(result.message); return; }
        verifiedStoreNotice = result.message;
      } else {
        const current = await readSubscription2027Account(uid);
        if (!guard.current.current(uid, revision)) return;
        if (action === 'claim') {
          if (!billing2027ClaimAvailable(current.billing, Date.parse(current.billing.server_now))) throw new Error('The server has not confirmed promotion eligibility.');
          await claimSportsman2027(uid);
        } else if (action === 'class') {
          if (!current.access.selection_required || !car) throw new Error('No class selection is currently required.');
          await changeActiveClass(car, uid);
        } else {
          if (current.access.selection_required) throw new Error('Confirm your active car class before continuing.');
          await onContinue?.();
          return;
        }
      }
      const next = await readSubscription2027Account(uid);
      if (!guard.current.current(uid, revision)) return;
      if (action === 'class' && (next.access.selection_required || next.access.active_class !== car)) throw new Error('The active class could not be confirmed. Refresh before retrying.');
      clock.current = Date.parse(next.billing.server_now) - Date.now(); setNow(Date.now() + clock.current); setLoaded({ userId: uid, account: next });
      await syncMembershipFromSubscription();
      if (verifiedStoreNotice && guard.current.current(uid, revision)) setStoreNotice(verifiedStoreNotice);
    } catch (reason) { if (guard.current.current(uid, revision)) setError(reason instanceof Error ? reason.message : 'The action could not be confirmed.'); }
    finally { if (mounted.current && owner.current === uid && pending.current === operation) { pending.current = null; setBusy(false); } }
  };
  const storeActions = restoreAvailable && account ? <div className="flex flex-wrap gap-2">
    <button type="button" className={actionClass} disabled={busy} onClick={() => void run('restore')}>{nativeQa ? 'Restore sandbox purchases' : 'Restore purchases'}</button>
    <button type="button" className={actionClass} disabled={busy} onClick={() => void run('refresh')}>Verify store access</button>
  </div> : undefined;
  return <div className="min-w-0 space-y-6 text-[#1A1B23]">
    {onBack && <button type="button" className={actionClass} disabled={busy} onClick={onBack}>Back</button>}
    {variant === 'plans' && <Subscription2027PlanCards storeAction={purchaseAvailable && account ? <div className="space-y-2">
      <button type="button" data-plan-action className={actionClass} disabled={busy} onClick={() => void run('purchase')}>{nativeQa ? 'Open sandbox store plans' : 'Open store plans'}</button>
      {nativeQa && <p className="text-sm">Verify that the store identifies this as a sandbox purchase before confirming.</p>}
    </div> : undefined} />}
    {userId && !account && !error && <p role="status">Checking your server-confirmed subscription…</p>}
    {error && <div role="alert" className="space-y-2 rounded-xl border border-red-200 bg-white p-4"><p>{error}</p><button type="button" className={actionClass} disabled={busy} onClick={() => setRetry(value => value + 1)}>Refresh subscription status</button></div>}
    {storeNotice && <p role="status" className="rounded-xl border bg-white p-4">{storeNotice}</p>}
    {account && <>
      <Subscription2027Management state={account.billing} serverNow={now} legacy={account.legacy} nativeContext={isNativeApp} storeActions={storeActions} />
      <Subscription2027ClassSelection key={userId + ':' + account.access.selection_required} access={account.access} busy={busy} onSelect={car => void run('class', car)} />
      <Subscription2027Changes key={userId + ':' + billing2027TierAt(account.billing, now)} tier={billing2027TierAt(account.billing, now)} />
      {billing2027ClaimAvailable(account.billing, now) && <section aria-label="Rookie transition" className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="text-xl font-bold">Your Rookie transition</h2>
        <p>Your existing Rookie access continues through January 30, 2027. Claim before January 31 at 12:00 AM Pacific.</p>
        <p>Claim 30 days of Sportsman from the time you claim. No payment required. No automatic billing.</p>
        <p>Claim window remaining: {Math.max(0, Math.ceil((Date.parse(account.billing.claim_window_end) - now) / 3600000))} hours.</p>
        <button type="button" disabled={busy} onClick={() => void run('claim')} className={actionClass}>{busy ? 'Confirming…' : 'Claim your 30 days of Sportsman'}</button>
      </section>}
      {variant === 'account' && <a href="/upgrade" className="inline-block min-h-11 py-3 font-semibold text-[#007DAE] underline">View Sportsman, Pro and Factory plans</a>}
      {onContinue && <section className="space-y-2 text-center"><p className="text-sm">Continue with your current server-confirmed access. This does not purchase or select a paid plan.</p><button type="button" className={actionClass + ' w-full bg-[#E1F5FC]'} disabled={busy || account.access.selection_required} onClick={() => void run('continue')}>{busy ? 'Confirming…' : 'Continue with current access'}</button></section>}
    </>}
    {import.meta.env.ONLYFAST_2027_PREVIEW && <p className="text-xs text-[#475569]">OnlyFast 2027 testing Preview · sandbox billing only.</p>}
  </div>;
}
