import { useBrowserCheckout } from './useBrowserCheckout';
import { observeCheckout, plansEvent } from '@/lib/checkoutDiagnostics';
import { tulsaCode, tulsaAppleUrl, tulsaOpen } from '@/lib/tulsa2027';
import ProTrialOffer from '@/components/ProTrialOffer';
import { analyticsEnabledInBuild, getAnalyticsConsent } from '@/lib/analytics';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PLANS_2027, SUBSCRIPTION_2027, native2027PackageId, subscription2027Price, subscription2027TierName, type Native2027PackageId, type Tier2027 } from '@/lib/subscription2027Catalog';
import { Billing2027RequestGuard, billing2027ClaimAvailable, billing2027TierAt, hasBilling2027ProviderSubscription, type Billing2027Status } from '@/lib/billing2027State';
import { readSubscription2027Account, claimSportsman2027 } from '@/lib/subscription2027Billing';
import { isActivePaidRow, syncMembershipFromSubscription, type UserSubscriptionRow } from '@/lib/subscription';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { isNativeApp } from '@/lib/paymentVisibility';
import { isNative2027QaContext, nativeSubscriptionManagementUrl } from '@/lib/nativeEnvironment';
import { runNative2027Billing, type Native2027BillingAction } from '@/lib/native2027Billing';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';
import { nativePurchasesEnabled } from '@/lib/nativePurchases';
import { isMedianUserAgent, nativePlatform } from '@/lib/nativeEnvironment';
import { changeActiveClass } from '@/lib/activeClass';
import { getDisciplineSetupClasses } from '@/lib/setupLibraryAccess';
import type { TestingAccountAccess } from '@/hooks/useTestingAccountAccess';
import MembershipPlanCard from './MembershipPlanCard';
import MembershipComparison from './MembershipComparison';
import './membership-plans.css';

type Account = Awaited<ReturnType<typeof readSubscription2027Account>>;
const actionClass = 'min-h-11 rounded-xl border border-[#007DAE] px-4 py-3 font-semibold text-[#007DAE] disabled:cursor-not-allowed disabled:opacity-60';
const displayPlans = [...PLANS_2027].reverse();
const { limits: sportsman } = SUBSCRIPTION_2027.sportsman;
const annualPro = SUBSCRIPTION_2027.pro.annualPrice!;
const annualSavings = (12 * SUBSCRIPTION_2027.pro.monthlyPrice - annualPro).toFixed(2);
const monthlyEquivalent = (annualPro / 12).toFixed(2).replace(/\.00$/, '');
const cardFeatures = {
  sportsman: [
    `${sportsman.maxBaseSetups} active base setups · ${sportsman.maxRaceWeekendSetups} active race setup slots`,
    `${sportsman.raceWeekendSetupLockHours}-hour editing window`,
    `${sportsman.timingUploadsPerRaceWeekend} timing scans · ${sportsman.setupAssistsPerRaceWeekend} Setup Assist per race weekend`,
  ],
  pro: [
    'Unlimited base and race setups',
    'Edit setups anytime',
    'Track Trace lap timing and telemetry',
    'Unlimited timing scans and Setup Assist',
    'Share and export setups',
  ],
  factory: [
    'Unlimited cars and classes',
    'Race dirt, pavement and road courses',
    'Unlimited base and race setups',
    'Edit any setup, anytime',
    'Track Trace lap timing and telemetry',
    'Compare laps, speed and G-forces',
    'Unlimited timing scans and Setup Assist',
    'Share and export setups for your crew',
    'Manage schedules and parts lists',
  ],
};

function GooglePlayPromo() {
  const [label, setLabel] = useState('Copy code');
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(tulsaCode);
      setLabel('Copied');
    } catch {
      setLabel('Hold code to copy');
    }
  }
  return <section aria-label="Google Play promo code" className="rounded-xl border border-[#91C9DE] bg-[#EFF9FF] px-3 pb-3 text-sm text-[#0C243B]">
    <div className="flex flex-wrap items-center justify-center gap-x-3">
      <strong className="select-all text-lg">{tulsaCode}</strong>
      <button type="button" onClick={copyCode} className="min-h-11 font-bold text-[#005979] underline" aria-live="polite">{label}</button>
    </div>
    <p>Tap <strong>Continue with Pro</strong>, then your Google Play payment method → <strong>Redeem code</strong>.</p>
    <p className="mt-1 font-semibold">Check for 30 days free before subscribing.</p>
  </section>;
}

export function Subscription2027PlanCards({ initialInterval = 'month', currentTier, onPurchase, busy = false, nativeQa = false, storeAction, restoreAction, recovery, planChanges, promo, checkoutPromo, diagnosticUser, loadingOptions, web }: {
  initialInterval?: 'month' | 'year'; currentTier?: string; storeAction?: React.ReactNode;
  onPurchase?: (identifier: Native2027PackageId) => void; busy?: boolean; nativeQa?: boolean;
  web?: ReturnType<typeof useBrowserCheckout>; loadingOptions?: boolean; diagnosticUser?: string; checkoutPromo?: React.ReactNode; promo?: React.ReactNode; restoreAction?: React.ReactNode; recovery?: React.ReactNode; planChanges?: React.ReactNode;
}) {
  const [interval, setInterval] = useState(initialInterval);
  const [selection, setSelection] = useState<Tier2027 | null>(null);
  useEffect(() => {
    if (selection && diagnosticUser) plansEvent(diagnosticUser, 'select', native2027PackageId(selection, interval));
  }, [diagnosticUser, selection, interval]);
  const showTrial = (!web || web.options?.eligible) && !storeAction && (!currentTier || currentTier === 'unsubscribed' || currentTier === 'rookie');
  const tulsaTrial = web?.options?.promo && selection==='pro' && interval==='month' && web.code.trim().toUpperCase()===tulsaCode;
  const selectable = !!onPurchase || !!storeAction;
  const selectInterval = (value: 'month' | 'year') => {
    setInterval(value);
    if (selectable) setSelection('pro');
  };
  return <section aria-label="2027 subscription plans" className="space-y-4">
    <header className="space-y-1 text-center">
      <h2 className="of-plan-heading">Choose your plan</h2>
      {promo}
      {showTrial && web && <div className="rounded-xl bg-[#0B233C] p-3 text-center font-bold text-white">Try Pro <span className="text-[#57DFFF]">free for {tulsaTrial?'30 days':'2 weeks'}</span></div>}
      {showTrial && !web && <div className="py-2"><ProTrialOffer interval={interval} /></div>}
      <p className="text-sm text-[#475569]">Ad-free on all plans</p>
      {currentTier && currentTier !== 'unsubscribed' && <p role="status" aria-label="Current membership" className="text-sm text-[#475569]">Current membership <strong className="ml-1 text-[#0F172A]">{subscription2027TierName(currentTier)}</strong></p>}
    </header>
    <div className="membership-plans membership-plans--compact">
      {displayPlans.map(plan => {
        const pro = plan.tier === 'pro';
        const price = subscription2027Price(plan.tier, pro ? interval : 'month');
        const selected = selection === plan.tier;
        return <MembershipPlanCard key={plan.tier} selected={selectable ? selected : undefined}
          onClick={selectable && !busy ? () => setSelection(plan.tier) : undefined} plan={{
          ...plan,
          badge: pro ? 'Best Value' : plan.tier === 'factory' ? 'Race teams' : undefined,
          description: plan.tier === 'factory' ? 'For teams running multiple cars and classes.' : pro ? 'Factory tools for one active car class.' : 'One active car class',
          synopsis: cardFeatures[plan.tier],
          priceDisplay: price,
          supportingText: '',
        }}>
          {pro && <>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#C8DEF1] bg-white p-1 text-sm font-semibold" role="group" aria-label="Pro billing interval">
              <button type="button" disabled={busy} aria-pressed={interval === 'month'} onClick={() => selectInterval('month')} className="min-h-11 rounded-lg px-2 text-[#075B7A] aria-pressed:bg-[#D9F2FC]">Monthly</button>
              <button type="button" disabled={busy} aria-pressed={interval === 'year'} onClick={() => selectInterval('year')} className="min-h-11 rounded-lg px-2 text-[#075B7A] aria-pressed:bg-[#D9F2FC]">Annual <span className="block text-xs">{subscription2027Price('pro', 'year')}</span></button>
            </div>
            <p className="of-pro-savings">Save ${annualSavings} vs. 12 monthly payments <span className="block">${monthlyEquivalent}/month when billed at ${annualPro}/year</span></p>
            {showTrial && <p className="mt-2 text-sm font-semibold text-[#075B7A]">*{tulsaTrial?'30':'14'} days free for eligible new subscribers, then {price} USD.</p>}
          </>}
          {selectable && <button type="button" aria-label={`Select ${plan.displayName}`} aria-pressed={selected} disabled={busy}
            onClick={() => setSelection(plan.tier)} className="membership-card__select">{selected ? 'Selected' : `Select ${plan.displayName}`}</button>}
        </MembershipPlanCard>;
      })}
    </div>
    <div className="mx-auto flex max-w-sm flex-col gap-2 text-center">
      {storeAction ?? (onPurchase ? <>
        {web && selection === 'pro' && interval === 'month' && web.options?.promo && <label className="block text-left font-semibold">Promo code (optional)
          <input type="text" maxLength={30} autoCapitalize="characters" autoComplete="off" disabled={busy} className="mt-1 block w-full rounded-xl border border-slate-400 bg-white p-3 text-base uppercase" value={web.code} onChange={e=>web.setCode(e.target.value)} />
        </label>}
        {web && selection==='pro' && web.options?.eligible && <p className="font-bold text-[#075B7A]">
          {tulsaTrial?'30 days free':'14 days free'}, then {subscription2027Price('pro',interval)} USD.
        </p>}
        {!web && selection === 'pro' && (interval === 'month' && checkoutPromo ? checkoutPromo : showTrial && <ProTrialOffer interval={interval} />)}
        {selection && <p className="text-sm text-[#475569]">{subscription2027TierName(selection)} · {subscription2027Price(selection, selection === 'pro' ? interval : 'month')}</p>}
        <button type="button" data-plan-action className="membership-cta !bg-[#007DAE] !text-white disabled:opacity-60"
          disabled={busy || !selection} onClick={() => { if (selection) onPurchase(native2027PackageId(selection, interval)); }}>{busy ? 'Working…' : selection === 'pro' ? 'Continue with Pro' : 'Continue'}</button>
        {!selection && <p className="text-sm text-[#475569]">Select a plan to continue.</p>}
        {nativeQa && <p className="text-xs text-[#475569]">Confirm the store sheet says Sandbox.</p>}
      </> : <button type="button" data-plan-action className="membership-cta disabled:opacity-60" disabled>{loadingOptions ? 'Loading subscription options…' : 'Purchases unavailable'}</button>)}
      {restoreAction}
      {recovery}
    </div>
    <div className="membership-disclosures">
      {web ? <p>Prices in USD. Subscriptions renew automatically until canceled. Manage or cancel in Account Settings.</p> : <p>New-plan prices are in USD. Your store shows localized prices and determines trial eligibility. Subscriptions renew automatically unless canceled in your store. Existing subscribers keep their original renewal terms.</p>}
      <p><a href="/privacy-policy" className="underline">Privacy Policy</a>{' · '}<a href="/terms-of-service" className="underline">Terms of Use</a></p>
    </div>
    <MembershipComparison catalog2027 plans={displayPlans}>{planChanges}</MembershipComparison>
  </section>;
}

export function Subscription2027Management({ state, serverNow, legacy = null, nativeContext = false, storeActions, viewPlans }: {
  state: Billing2027Status; serverNow: number; legacy?: UserSubscriptionRow | null; nativeContext?: boolean;
  storeActions?: React.ReactNode; viewPlans?: React.ReactNode;
}) {
  const tier = billing2027TierAt(state, serverNow);
  const promo = tier !== 'unsubscribed' && !!state.promo_expires_at && Date.parse(state.promo_expires_at) > serverNow;
  const trial = tier !== 'unsubscribed' && !!state.trial_ends_at && Date.parse(state.trial_ends_at) > serverNow;
  const store = state.store || (!state.provider && legacy?.subscription_source === 'revenuecat' ? legacy.revenuecat_store : null);
  const provider = state.provider || (legacy?.subscription_source === 'revenuecat' ? 'revenuecat' : legacy?.stripe_subscription_id ? 'stripe' : null);
  const management = store === 'app_store' ? 'https://apps.apple.com/account/subscriptions' : store === 'play_store' ? 'https://play.google.com/store/account/subscriptions' : null;
  const expiration = state.expires_at || (!state.provider && legacy?.subscription_source === 'revenuecat' ? legacy.revenuecat_expires_at : null);
  const storeName = store === 'app_store' ? 'App Store' : 'Google Play';
  const legacyPlan = legacy?.plan === 'pro' ? 'Pro' : ['team', 'teams'].includes(legacy?.plan || '') ? 'Teams' : null;
  return <section aria-label="2027 subscription management" className="min-w-0 space-y-3 rounded-2xl border bg-white p-4 text-[#1A1B23]">
    <dl>
      <dt className="text-sm font-semibold text-[#475569]">Current membership</dt>
      <dd className="text-xl font-bold text-[#0F172A]">{subscription2027TierName(tier)}</dd>
    </dl>
    <div className="space-y-1 text-sm text-[#475569]">
      {state.interval && <p>{state.interval === 'year' ? 'Annual' : 'Monthly'} subscription</p>}
      {trial && <p>Trial ends {new Date(state.trial_ends_at!).toLocaleDateString()}.</p>}
      {promo ? <p>30-day Sportsman promotion through {new Date(state.promo_expires_at!).toLocaleDateString()}. No automatic billing.</p>
        : expiration && (!trial || expiration !== state.trial_ends_at) && <p>{Date.parse(expiration) <= serverNow ? 'Access ended' : 'Access through'} {new Date(expiration).toLocaleDateString()}.</p>}
      {state.will_renew === false && <p>Renewal is canceled.</p>}
      {legacyPlan && legacyPlan !== subscription2027TierName(tier) && <p>Original plan · {legacyPlan}</p>}
      {state.grandfathered && (state.protection_ends_at
        ? <p>Your original renewal terms are protected through {new Date(state.protection_ends_at).toLocaleDateString()}.</p>
        : <p>Your legacy Pro price stays with your original provider while that subscription remains eligible and continuous.</p>)}
      {state.protection_status === 'candidate' && <p>Price protection is awaiting verification.</p>}
      {state.protection_status === 'review_required' && <p>Contact your provider to verify your renewal terms.</p>}
      {tier === 'unsubscribed' && <p>Your saved setups and telemetry are kept.</p>}
      {provider === 'stripe' && <p>Manage your web subscription in browser Account Settings.</p>}
      {!nativeContext && provider === 'revenuecat' && <p>Restore purchases in the OnlyFast app.</p>}
    </div>
    <div className="flex flex-col gap-2">
      {viewPlans}
      {management && <a className="flex min-h-11 items-center justify-center rounded-xl border border-[#007DAE] px-3 text-center text-sm font-semibold text-[#007DAE]" href={management} target="_blank" rel="noopener noreferrer">Manage in {storeName}</a>}
      {storeActions}
    </div>
  </section>;
}

export function Subscription2027Changes({ tier }: { tier: string }) {
  const effectiveTier = tier === 'team' ? 'factory' : tier;
  const options = displayPlans.filter(plan => plan.tier !== effectiveTier);
  const [selected, setSelected] = useState<Tier2027 | ''>('');
  const target = options.find(plan => plan.tier === selected);
  return <section aria-label="Plan change preparation" className="mt-3 space-y-2 border-t border-[#D5DBE4] pt-3 text-sm">
    <label className="block font-semibold" htmlFor="subscription-target-plan">Compare with your current plan</label>
    <select id="subscription-target-plan" value={target?.tier || ''} onChange={event => setSelected(event.target.value as Tier2027 | '')} className="min-h-11 w-full rounded-xl border bg-white px-3">
      <option value="">Choose a plan to compare</option>{options.map(plan => <option key={plan.tier} value={plan.tier}>{plan.displayName}</option>)}
    </select>
    {target && <div className="space-y-2" role="status">
      <p>{subscription2027TierName(tier)} → {target.displayName}. Preview only.</p>
      <p>{target.tier === 'factory' ? 'Factory includes every Pro tool across unlimited cars and classes. Compare Track Trace laps, share setups with your crew and plan races across disciplines.' : effectiveTier === 'factory' ? 'After your provider confirms the downgrade, select one active car class when the server requires it. Other saved classes and their data are preserved.' : target.tier === 'pro' ? 'Unlock Track Trace Telemetry, unlimited setups, and unlimited Setup Assist with Pro.' : 'Sportsman applies its active-slot limits and 48-hour editing window. New Track Trace recording is locked; eligible saved telemetry remains read-only.'}</p>
      {target.tier === 'sportsman' && <p>Excess saved setups and telemetry are retained under the existing class, archive and editing permissions.</p>}
    </div>}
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

function signal(uid:string,stage:string) {
  if (import.meta.env.ONLYFAST_2027_RELEASE && analyticsEnabledInBuild() && getAnalyticsConsent()==='granted') {
    void Promise.resolve(supabase.rpc('of_signup_signal',{expected_user:uid,stage})).catch(()=>{});
  }
}
function verifiedSignup(account: Account, uid: string, at: number) {
  const tier = billing2027TierAt(account.billing, at);
  return account.billing.user_id === uid && hasBilling2027ProviderSubscription(account.billing, at) &&
    tier !== 'unsubscribed' && account.access.tier === tier && !account.access.selection_required;
}
export default function Subscription2027Plans({ userId, variant = 'plans', onContinue, onBack, onboarding = false, showBrand = false }: {
  userId?: string; variant?: 'plans' | 'account'; onContinue?: () => void | Promise<void>; onBack?: () => void; onboarding?: boolean; showBrand?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ userId: string; account: Account } | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0), [now, setNow] = useState(Date.now());
  const [storeNotice, setStoreNotice] = useState('');
  const autoAttempt = useRef<string | null>(null);
  const [storeFailed, setStoreFailed] = useState(false);
  const guard = useRef(new Billing2027RequestGuard()), pending = useRef<symbol | null>(null), owner = useRef(userId), clock = useRef(0), mounted = useRef(false);
  owner.current = userId;
  const account = loaded && loaded.userId === userId ? loaded.account : null;
  const web = useBrowserCheckout(userId);
  const nativeQa = !!import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM && isNative2027QaContext(import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM,
    import.meta.env.ONLYFAST_2027_NATIVE_QA_ORIGIN, supabaseUrl);
  const release = useRelease2027Controls(userId ?? null);
  const nativeRelease = import.meta.env.ONLYFAST_2027_RELEASE && nativePurchasesEnabled && isMedianUserAgent(navigator.userAgent) && release.offering_selection;
  const restoreAvailable = nativeQa || nativeRelease;
  useEffect(()=>{
    if (variant==='plans' && userId && account) {
      signal(userId,'plans');
      plansEvent(userId,'view');
    }
  },[variant,userId,!!account]);
  const purchaseAvailable = nativeQa || (nativeRelease && release.purchase_ui);
  useEffect(() => {
    const requestGuard = guard.current;
    autoAttempt.current = null;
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
        if (active && guard.current.current(userId, revision)) { if (variant === 'plans') plansEvent(userId,'plans_error'); setLoaded(null); setError(reason instanceof Error ? reason.message : 'Subscription status is unavailable.'); }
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
  const run = async (action: 'claim' | 'continue' | 'finishSignup' | 'class' | Native2027BillingAction, car?: string, selectedPackage?: Native2027PackageId) => {
    if (!userId || pending.current) return;
    const uid = userId, revision = guard.current.begin(uid);
    const operation = Symbol();
    pending.current = operation; setBusy(true); setError(''); setStoreNotice(''); setStoreFailed(false);
    const storeAction = action === 'purchase' || action === 'restore' || action === 'refresh';
    const checkout = action === 'purchase' ? observeCheckout(uid, selectedPackage) : undefined;
    let verifiedStoreNotice = '';
    try {
      if (storeAction) {
        if (!(import.meta.env.ONLYFAST_2027_RELEASE || import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM) ||
            (action === 'purchase' ? !purchaseAvailable : !restoreAvailable)) throw new Error('Store subscriptions are unavailable in this environment.');
        if (!guard.current.current(uid, revision)) return;
        if (action === 'purchase') signal(uid,'purchase');
        let result = await runNative2027Billing(uid, action, selectedPackage, checkout?.observe);
        checkout?.returned(result);
        // Retry verification only, never the store transaction. A canceled purchase
        // and an empty restore are terminal and do not start this loop.
        if (!guard.current.current(uid, revision)) return;
        if (onboarding && result.pending) {
          setStoreNotice('Waiting for store confirmation. We’ll check again automatically. You don’t need to purchase again.');
          for (const delay of [1500, 3000, 5000]) {
            await new Promise(resolve => setTimeout(resolve, delay));
            if (!guard.current.current(uid, revision)) return;
            try { result = await runNative2027Billing(uid, 'refresh'); }
            catch { continue; }
            if (!guard.current.current(uid, revision)) return;
            if (!result.pending) break;
          }
        }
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
          if (billing2027TierAt(current.billing, Date.parse(current.billing.server_now)) === 'unsubscribed') {
            throw new Error('Choose a plan or restore your subscription to continue.');
          }
          if (action === 'finishSignup' && !verifiedSignup(current, uid, Date.parse(current.billing.server_now))) {
            setLoaded({ userId: uid, account: current });
            throw new Error('Membership changed. Refresh your subscription status to continue.');
          }
          signal(uid,'continue');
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
    } catch (reason) {
      checkout?.failed(reason);
      if (guard.current.current(uid, revision)) {
        const message = reason instanceof Error ? reason.message : 'The action could not be confirmed. Please try again.';
        if (storeAction) { setStoreFailed(true); setStoreNotice(message); }
        else setError(message);
      }
    }
    finally { if (mounted.current && owner.current === uid && pending.current === operation) { pending.current = null; setBusy(false); } }
  };
  const tier = account ? billing2027TierAt(account.billing, now) : undefined;
  const activeSubscription = account && (hasBilling2027ProviderSubscription(account.billing, now) || isActivePaidRow(account.legacy));
  // A plan that hasn't been selected yet is not a checkout failure.
  const waitingForOptions = variant === 'plans' && isNativeApp && !!userId && !error &&
    !activeSubscription && (!account || !purchaseAvailable);
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    setStalled(false);
    if (!waitingForOptions || !userId) return;
    let timer: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(() => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', watch);
        setStalled(true);
        plansEvent(userId, 'unavailable_error');
      }, 10_000);
    };
    document.addEventListener('visibilitychange', watch);
    watch();
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', watch);
    };
  }, [waitingForOptions, userId, retry]);
  // Signup only. The same guarded continue action rechecks the signed-in
  // account before saving the selected class, including after a cold start.
  const readyToFinish = onboarding && variant === 'plans' && userId && onContinue && account &&
    verifiedSignup(account, userId, now);
  useEffect(() => {
    if (!readyToFinish || !userId || busy || pending.current || autoAttempt.current === userId) return;
    autoAttempt.current = userId;
    void run('finishSignup');
  }, [readyToFinish, userId, busy, run]);
  const originalStore = account?.billing.provider ? account.billing.store
    : account?.legacy?.subscription_source === 'revenuecat' ? account.legacy.revenuecat_store : null;
  const manageUrl = originalStore ? nativeSubscriptionManagementUrl(null, originalStore) : null;
  const webReady=!!(web.browser && web.options?.enabled && account && !activeSubscription && !purchaseAvailable);
  const webManage=web.browser && account?.billing.provider==='stripe' ?
    <button type="button" className={actionClass} disabled={web.busy} onClick={()=>void web.run('portal')}>Manage or cancel subscription</button> : undefined;
  const managementAction = activeSubscription && isNativeApp ? manageUrl
    ? <a data-plan-action className="membership-cta !bg-[#007DAE] !text-white" href={manageUrl} target="_blank" rel="noopener noreferrer">
      Change plan in {originalStore === 'app_store' ? 'App Store' : 'Google Play'}</a>
    : <p role="status" className="text-sm text-[#475569]">Change your existing subscription through the provider you originally purchased from.</p>
    : undefined;
  const restoreAction = account && (restoreAvailable || isNativeApp) ? <button type="button"
    className="min-h-11 w-full rounded-xl px-3 text-sm font-semibold text-[#007DAE] underline disabled:cursor-not-allowed disabled:opacity-60"
    disabled={busy || !restoreAvailable} onClick={() => void run('restore')}>Restore Purchases</button> : undefined;
  const platform = purchaseAvailable ? nativePlatform(navigator.userAgent, navigator.maxTouchPoints) : null;
  const promo = platform && account && !activeSubscription && tulsaOpen(now) ? (
    <details className="mx-auto max-w-md rounded-xl border border-[#007DAE] bg-[#EFF9FF] px-4 text-left text-sm text-[#0C243B]">
      <summary className="cursor-pointer py-3 text-center font-bold text-[#005979]">Have a promo code? · Tulsa Shootout</summary>
      <div className="space-y-2 pb-3">
        <p className="text-lg font-extrabold">Pro Monthly · {platform === 'ios' ? '1 month' : '30 days'} free</p>
        <p>New subscribers only. Redeem <strong className="select-all">{tulsaCode}</strong> by Jan 31, 2027 while available. Then $7.99/month US unless canceled. Replaces the 2-week trial.</p>
        {platform === 'android' ? <>
          <p>Open Google Play below. Tap your payment method, choose <strong>Redeem code</strong> and enter <strong className="select-all">{tulsaCode}</strong>. Only subscribe if Google shows 30 days free.</p>
          <button type="button" className={actionClass + ' w-full bg-white'} disabled={busy}
            onClick={() => void run('purchase', undefined, '$rc_monthly')}>Open Pro Monthly in Google Play</button>
        </> : <>
          <p>Confirm the free month in the App Store. Return here and tap Restore Purchases to verify your access.</p>
          {!busy && <a className={actionClass + ' block bg-white text-center'} href={tulsaAppleUrl} target="_blank" rel="noopener noreferrer">Redeem {tulsaCode} in the App Store</a>}
          {restoreAction}
        </>}
        {storeNotice && <p role="status">{storeNotice}</p>}
      </div>
    </details>
  ) : null;
  const checkSubscription = (label: string) => <button type="button"
    className="min-h-11 px-3 text-sm font-semibold text-[#007DAE] underline disabled:opacity-60"
    disabled={busy} onClick={() => void run('refresh')}>{label}</button>;
  const recovery = restoreAvailable && account ? <div className="text-center text-sm text-[#475569]">
    {storeNotice && <p role={storeFailed ? 'alert' : 'status'}>{storeNotice}</p>}
    <details open={storeNotice ? true : undefined}>
      <summary className="inline-flex min-h-11 cursor-pointer items-center px-3 underline">Store help</summary>
      <div>{checkSubscription('Verify store access')}</div>
    </details>
  </div> : undefined;
  if (readyToFinish && (busy || autoAttempt.current !== userId)) {
    return <p role="status" className="p-6 text-center font-semibold">Membership confirmed. Opening your dashboard…</p>;
  }
  return <div className={`min-w-0 space-y-4 text-[#1A1B23]${variant === 'plans' ? ' mx-auto max-w-5xl' : ''}`}>
    {(showBrand || onBack) && <div className="relative flex min-h-11 items-center justify-center px-12">
      {onBack && <button type="button" className="membership-back !top-0" disabled={busy} onClick={onBack} aria-label="Go back"><ChevronLeft size={20} aria-hidden="true" /></button>}
      {showBrand && <img className="block h-auto w-32" src="/onlyfast-logo.png" alt="OnlyFast" width="1250" height="455" />}
    </div>}
    {waitingForOptions && stalled && !account && <button type="button" className={actionClass} disabled={busy} onClick={() => setRetry(value => value + 1)}>Refresh subscription status</button>}
    {userId && !account && !error && !waitingForOptions && <p role="status" className="text-sm">Checking your membership…</p>}
    {error && <div role="alert" className="space-y-2 rounded-xl border border-red-200 bg-white p-4"><p>{error}</p><button type="button" className={actionClass} disabled={busy} onClick={() => setRetry(value => value + 1)}>Refresh subscription status</button></div>}
    {web.browser && web.message && <div role="status" className="rounded-xl bg-white p-3 text-center">
      {web.message} {web.message==='Another checkout is open.' && <button type="button" className="underline" disabled={web.busy} onClick={()=>void web.run('cancel')}>Close unfinished checkout</button>}
    </div>}
    {variant === 'plans' && <Subscription2027PlanCards currentTier={tier}
      web={webReady ? web : undefined}
      loadingOptions={(waitingForOptions && !stalled) || (web.browser && !web.options && !web.message)}
      diagnosticUser={purchaseAvailable && account && !activeSubscription ? userId : undefined}
      checkoutPromo={platform === 'android' && promo ? <GooglePlayPromo /> : null}
      busy={busy || (web.browser && web.busy)} nativeQa={nativeQa} promo={promo} storeAction={managementAction ?? webManage}
      onPurchase={purchaseAvailable && account && !activeSubscription ? identifier => void run('purchase', undefined, identifier) : webReady ? identifier=>void web.run('start',identifier) : undefined}
      restoreAction={restoreAction} recovery={recovery}
      planChanges={tier && <Subscription2027Changes key={userId + ':' + tier} tier={tier} />} />}
    {account && <>
      {variant === 'account' && <Subscription2027Management state={account.billing} serverNow={now} legacy={account.legacy}
        nativeContext={isNativeApp} storeActions={<>
          {webManage}
          {promo}
          {restoreAction}
          {restoreAvailable && <div className="text-center">
            {checkSubscription('Check subscription')}
            {storeNotice && <p role={storeFailed ? 'alert' : 'status'} className="text-sm text-[#475569]">{storeNotice.replace('Verify store access', 'Check subscription')}</p>}
          </div>}
        </>}
        viewPlans={<div className="space-y-3">
          {!activeSubscription && (tier==='unsubscribed'||tier==='rookie') && <ProTrialOffer />}
          <a href="/upgrade" className="flex min-h-12 items-center justify-center rounded-xl bg-[#006D9C] px-3 text-center text-lg font-extrabold text-white">Choose your plan</a>
        </div>} />}
      <Subscription2027ClassSelection key={userId + ':' + account.access.selection_required} access={account.access} busy={busy} onSelect={car => void run('class', car)} />
      {billing2027ClaimAvailable(account.billing, now) && <section aria-label="Rookie transition" className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="text-xl font-bold">Your Rookie transition</h2>
        <p>Your existing Rookie access continues through January 30, 2027. Claim before January 31 at 12:00 AM Pacific.</p>
        <p>Claim 30 days of Sportsman from the time you claim. No payment required. No automatic billing.</p>
        <p>Claim window remaining: {Math.max(0, Math.ceil((Date.parse(account.billing.claim_window_end) - now) / 3600000))} hours.</p>
        <button type="button" disabled={busy} onClick={() => void run('claim')} className={actionClass}>{busy ? 'Confirming…' : 'Claim your 30 days of Sportsman'}</button>
      </section>}
      {onContinue && tier === 'unsubscribed' && !purchaseAvailable && !webReady && !(web.browser && !web.options && !web.message) && (!waitingForOptions || stalled) && <div role="status" className="text-sm text-center p-3">
        {isNativeApp ? 'Store checkout is unavailable. Reopen OnlyFast and check your subscription.' : <>
          Choose a plan in the OnlyFast app using this account, then refresh here.
          <div className="flex justify-center gap-4 py-3">
            <a className="underline" href="https://apps.apple.com/us/app/onlyfast/id6792149373">App Store</a>
            <a className="underline" href="https://play.google.com/store/apps/details?id=app.onlyfast">Google Play</a>
          </div>
        </>}
        <button type="button" className="underline p-3" onClick={()=>setRetry(value=>value+1)}>Refresh membership</button>
      </div>}
      {onContinue && tier && tier !== 'unsubscribed' && <button type="button" className={actionClass + ' mx-auto block w-full max-w-sm'} disabled={busy || account.access.selection_required} onClick={() => void run('continue')}>{busy ? 'Confirming…' : 'Continue with current access'}</button>}
    </>}
  </div>;
}
