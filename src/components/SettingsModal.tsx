import React, { useState, useEffect, useLayoutEffect } from 'react';
import { enterAnalyticsScreen } from '@/lib/analytics';
import AnalyticsPrivacyControl from './AnalyticsPrivacyControl';
import { nativeAds, NATIVE_ADS_ROLLOUT_USER_ID } from '@/lib/nativeAds';
import NativeSubscriptionControls from '@/components/NativeSubscriptionControls';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useRelease2027Controls } from '@/hooks/useRelease2027Controls';
import { User } from '@supabase/supabase-js';
import {
  AccountStatus,
  deriveAccountStatus,
  fetchUserSubscription,
} from '@/lib/subscription';
import { hideExternalPayments, isMedianIOSApp, isNativeApp, nativeBillingMessage } from '@/lib/paymentVisibility';
import { nativeSubscriptionManagementUrl } from '@/lib/nativeEnvironment';
import { useBetaFeatures } from '@/hooks/useBetaFeatures';
import { BETA_FEATURES } from '@/lib/betaFeatures';
import { Link } from 'react-router-dom';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
}

const SUPPORT_EMAIL = 'admin@onlyfast.app';
const Subscription2027Settings = React.lazy(() => import('./Subscription2027Plans'));

const clearDeletedAccountLocalState = (userId: string) => {
  const shouldRemoveKey = (key: string) => (
    key.startsWith('onlyfast_') ||
    key.startsWith('nickname_override_') ||
    key.startsWith('car_number_override_') ||
    (key.startsWith('sb-') && key.endsWith('-auth-token')) ||
    key === 'pending_plan_redirect' ||
    key.includes(userId)
  );

  const clearStorage = (storage: Storage) => {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) keys.push(key);
    }
    keys.forEach((key) => {
      if (shouldRemoveKey(key)) storage.removeItem(key);
    });
  };

  try { clearStorage(localStorage); } catch { /* ignore */ }
  try { clearStorage(sessionStorage); } catch { /* ignore */ }
};

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, user }) => {
  const release = useRelease2027Controls(user?.id ?? null);
  const phase2027 = import.meta.env.ONLYFAST_2027_RELEASE || (import.meta.env.ONLYFAST_2027_PREVIEW && supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co') || release.entitlement_enforcement;
  useLayoutEffect(() => { if (isOpen) return nativeAds.suspend('settings'); }, [isOpen]);
  useEffect(() => { if (isOpen) return enterAnalyticsScreen('Settings'); }, [isOpen]);
  const { betaIndicatorLabel, hasBetaFeature, testerKind } = useBetaFeatures();
  const hasExperimentalFullAccess =
    testerKind === 'experimental' &&
    hasBetaFeature(BETA_FEATURES.testAccountFullAccess);
  const [nickname, setNickname] = useState('');
  const [carNumber, setCarNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  // Subscription state (read-only display, sourced from user_subscriptions).
  const [account, setAccount] = useState<AccountStatus | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [subError, setSubError] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  // Smaller "Cancel Subscription" secondary action → confirm before acting.
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [adPrivacyMessage, setAdPrivacyMessage] = useState('');
  const [requestingAdPrivacy, setRequestingAdPrivacy] = useState(false);
  const [adDiagnostics, setAdDiagnostics] = useState<ReturnType<typeof nativeAds.getDiagnostics> | null>(() =>
    nativeAds?.canViewDiagnostics?.(user.id) ? nativeAds.getDiagnostics() : null);

  useEffect(() => {
    if (!isOpen || user.id !== NATIVE_ADS_ROLLOUT_USER_ID) { setAdDiagnostics(null); return; }
    const unsubscribe = nativeAds.subscribeDiagnostics(value => {
      setAdDiagnostics(nativeAds.canViewDiagnostics(user.id) && value.rolloutAccount ? value : null);
    });
    const timer = setInterval(() => {
      setAdDiagnostics(nativeAds.canViewDiagnostics(user.id) ? nativeAds.getDiagnostics() : null);
    }, 1000);
    return () => { unsubscribe(); clearInterval(timer); };
  }, [isOpen, user.id]);


  useEffect(() => {
    let active = true;
    if (isOpen && user) {
      const meta: any = user.user_metadata || {};
      const localOverride = (() => {
        try { return localStorage.getItem(`nickname_override_${user.id}`) || ''; } catch { return ''; }
      })();
      const localCarNumber = (() => {
        try { return localStorage.getItem(`car_number_override_${user.id}`); } catch { return null; }
      })();
      setNickname(localOverride || meta.nickname || (user.email?.split('@')[0] || ''));
      setCarNumber(localCarNumber !== null ? localCarNumber : (meta.car_number || ''));
      setMessage('');
      setSubError('');
      setDeleteError('');
      setDeleteConfirmText('');
      setDeleteConfirmOpen(false);

      // Load subscription status from public.user_subscriptions.
      setAccount(null);
      setSubLoading(true);
      if (!phase2027) fetchUserSubscription(user.id)
        .then(async row => {
          const { data } = await supabase.auth.getSession();
          if (active && data.session?.user.id === user.id) setAccount(deriveAccountStatus(row));
        })
        .catch(() => { if (active) setSubError('Could not load your subscription. Please refresh and try again.'); })
        .finally(() => { if (active) setSubLoading(false); });
    }
    return () => { active = false; };
  }, [hasExperimentalFullAccess, isOpen, user]);

  useEffect(() => {
    if (!isOpen || phase2027) return;
    let active = true;
    const refresh = () => {
      void supabase.auth.getSession().then(async ({ data }) => {
        if (!active || data.session?.user.id !== user.id) return;
        setAccount(current => current ? deriveAccountStatus(current.row) : null);
        const row = await fetchUserSubscription(user.id);
        const current = await supabase.auth.getSession();
        if (active && current.data.session?.user.id === user.id) setAccount(deriveAccountStatus(row));
      }).catch(() => {});
    };
    window.addEventListener('membership-updated', refresh);
    return () => { active = false; window.removeEventListener('membership-updated', refresh); };
  }, [isOpen, user.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSaveProfile = async () => {
    const trimmed = nickname.trim();
    const trimmedCarNumber = carNumber.trim();
    if (!trimmed) { setMessage('Nickname cannot be empty'); return; }
    if (trimmed.length < 2) { setMessage('Nickname must be at least 2 characters'); return; }
    if (trimmedCarNumber.length > 12) { setMessage('Car number must be 12 characters or less'); return; }

    setSaving(true);
    setMessage('');

    let localSaved = false;
    try {
      localStorage.setItem(`nickname_override_${user.id}`, trimmed);
      localStorage.setItem(`car_number_override_${user.id}`, trimmedCarNumber);
      localSaved = true;
    } catch { /* ignore */ }

    try {
      window.dispatchEvent(new CustomEvent('nickname-updated', {
        detail: { userId: user.id, nickname: trimmed },
      }));
    } catch {/* non-fatal */}

    try {
      window.dispatchEvent(new CustomEvent('car-number-updated', {
        detail: { userId: user.id, carNumber: trimmedCarNumber },
      }));
    } catch {/* non-fatal */}

    let remoteOk = false;
    let remoteErrMsg = '';
    try {
      const updatePromise = supabase.auth.updateUser({
        data: { ...(user.user_metadata || {}), nickname: trimmed, car_number: trimmedCarNumber },
      });
      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
        setTimeout(() => resolve({ data: null, error: new Error('Gateway timeout (10s)') }), 10000)
      );
      const result: any = await Promise.race([updatePromise, timeoutPromise]);
      if (result?.error) {
        remoteErrMsg = result.error.message || 'Update failed';
      } else {
        remoteOk = true;
      }
    } catch (err: any) {
      remoteErrMsg = err?.message || 'Update failed';
    }

    if (remoteOk) {
      setMessage('Profile saved');
      setTimeout(() => setMessage(''), 2500);
    } else if (localSaved) {
      setMessage('Profile saved locally (sync pending - will retry)');
      setTimeout(() => setMessage(''), 3500);
    } else {
      setMessage('Error: ' + remoteErrMsg);
    }

    setSaving(false);
  };

  const readFunctionError = async (error: any, fallback: string): Promise<string> => {
    const context = error?.context;
    if (context && typeof context.clone === 'function') {
      try {
        const body = await context.clone().json();
        if (body?.error) return String(body.error);
      } catch {
        try {
          const text = await context.clone().text();
          if (text) return text;
        } catch {/* ignore */}
      }
    }
    return error?.message || fallback;
  };

  // Open the Stripe Billing Portal so the user can manage / cancel.
  const handleManageBilling = async () => {
    setSubError('');
    if (hideExternalPayments) {
      setSubError(nativeBillingMessage);
      return;
    }

    setPortalLoading(true);
    try {
      // Require a logged-in session and pass the access token explicitly.
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        throw new Error('You must be logged in to manage billing.');
      }

      const { data, error } = await supabase.functions.invoke('create-billing-portal-session', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (error) {
        throw new Error(await readFunctionError(error, 'Unable to open billing portal. Please try again.'));
      }
      const url = (data as any)?.url;
      if (!url) {
        throw new Error((data as any)?.error || 'Could not open the billing portal.');
      }
      window.location.href = url;
    } catch (err: any) {
      setSubError(err?.message || 'Unable to open billing portal. Please try again.');
      setPortalLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm account deletion.');
      return;
    }

    setDeleteLoading(true);
    setDeleteError('');
    setMessage('');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        throw new Error('You must be logged in to delete your account.');
      }

      const { data, error } = await supabase.functions.invoke('delete-account', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (error) {
        throw new Error(await readFunctionError(error, 'Unable to delete your account. Please try again.'));
      }
      if (!(data as any)?.ok) {
        throw new Error((data as any)?.error || 'Unable to delete your account. Please try again.');
      }

      try { await supabase.auth.signOut(); } catch { /* auth user may already be deleted */ }
      clearDeletedAccountLocalState(user.id);
      setDeleteConfirmOpen(false);
      setMessage('Account deleted. Returning to OnlyFast...');
      setTimeout(() => { window.location.assign('/'); }, 300);
    } catch (err: any) {
      setDeleteError(err?.message || `Unable to delete your account. Please contact ${SUPPORT_EMAIL}.`);
      setDeleteLoading(false);
    }
  };


  const planBadge = (() => {
    if (!account) return null;
    const styles: Record<string, string> = {
      Admin: 'bg-purple-100 text-purple-700 border-purple-200',
      Pro: 'bg-[#00A8E8]/10 text-[#00A8E8] border-[#00A8E8]/30',
      Teams: 'bg-[#00A8E8]/10 text-[#00A8E8] border-[#00A8E8]/30',
      Free: 'bg-gray-100 text-gray-600 border-gray-200',
    };
    return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${styles[account.label]}`}>
        {account.label}
      </span>
    );
  })();

  const hasStripeCustomer = Boolean(account?.row?.stripe_customer_id);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-[#E5E7EB] max-h-[90vh] overflow-y-auto"
      >
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <h2 id="settings-title" className="text-lg font-bold text-[#1A1B23] flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            Settings
            {betaIndicatorLabel && (
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                {betaIndicatorLabel}
              </span>
            )}
          </h2>
          <button onClick={onClose} className="text-[#9CA3AF] hover:text-[#1A1B23] p-1 rounded focus:outline-none focus:ring-2 focus:ring-[#00A8E8]" aria-label="Close settings">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {message && (
            <div className={`px-4 py-2 rounded-lg text-sm ${message.startsWith('Error') ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
              {message}
            </div>
          )}

          {/* Temporary rollout status: no native identifiers or consent response payloads. */}
          {user.id === NATIVE_ADS_ROLLOUT_USER_ID && nativeAds.canViewDiagnostics(user.id) && adDiagnostics?.rolloutAccount && (
            <section aria-label="AdMob test status" className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3">
              <h3 className="text-sm font-bold text-[#1A1B23] mb-2">AdMob test status</h3>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#6B7280]" aria-live="polite">
                <dt>Advertising enabled</dt><dd>{adDiagnostics.enabled ? 'Yes' : 'No'}</dd>
                <dt>Advertising mode</dt><dd>{adDiagnostics.mode}</dd>
                <dt>Rookie eligible</dt><dd>{adDiagnostics.eligible ? 'Yes' : 'No'}</dd>
                <dt>Median bridge available</dt><dd>{adDiagnostics.bridgeAvailable ? 'Yes' : 'No'}</dd>
                <dt>Device verification</dt><dd className="break-words">{adDiagnostics.device}</dd>
                <dt>Device initialization</dt><dd>{adDiagnostics.deviceInitialization}</dd>
                <dt>Device waiting for</dt><dd className="break-words">{adDiagnostics.deviceWaitingFor.join(', ') || 'None'}</dd>
                <dt>Native consent</dt><dd>{adDiagnostics.consent === 'unverified' ? 'Completed (permission unverified)' : adDiagnostics.consent}</dd>
                <dt>Consent initialization</dt><dd>{adDiagnostics.consentInitialization}</dd>
                <dt>Initialization waiting for</dt><dd className="break-words">{adDiagnostics.initializationBlockers.join(', ') || 'None'}</dd>
                <dt>Last screen prerequisites</dt><dd className="break-words">{adDiagnostics.lastScreenInitializationBlockers.join(', ') || 'None'}</dd>
                <dt>Current screen blocker</dt><dd>{adDiagnostics.currentScreen?.blocker ?? 'None'}</dd>
                <dt>Native keyboard state</dt><dd>{adDiagnostics.currentScreen?.keyboardVisibility ?? 'Unknown'}</dd>
                <dt>Keyboard state check</dt><dd>{adDiagnostics.currentScreen?.keyboardCheck ?? 'Not started'}</dd>
                <dt>Stale keyboard corrected</dt><dd>{adDiagnostics.currentScreen?.staleKeyboardVisibilityCorrected ? 'Yes — confirmed hidden by native read' : 'No'}</dd>
                <dt>Last underlying screen</dt><dd className="break-words">{adDiagnostics.lastScreenObservation ? `${adDiagnostics.lastScreenObservation.placement}: ${adDiagnostics.lastScreenObservation.blockers.join(', ') || 'None'}` : 'Not observed'}</dd>
                <dt>Before Settings (last underlying screen)</dt><dd className="break-words">{adDiagnostics.beforeSettingsObservation ? `${adDiagnostics.beforeSettingsObservation.placement}: ${adDiagnostics.beforeSettingsObservation.blockers.join(', ') || 'None'}` : 'Not observed'}</dd>
                <dt>Native request state</dt><dd>{adDiagnostics.nativeRequestState}</dd>
                <dt>Banner request sent</dt><dd>{adDiagnostics.bannerCommandDispatched ? 'Yes' : 'No'}</dd>
                <dt>Last interstitial trigger</dt><dd>{adDiagnostics.lastInterstitialTrigger ?? 'None'}</dd>
                <dt>Interstitial request sent</dt><dd>{adDiagnostics.lastInterstitialRequestDispatched ? 'Yes' : 'No'}</dd>
                <dt>Interstitial suppression</dt><dd className="break-words">{adDiagnostics.lastInterstitialSuppression ?? 'None'}</dd>
                <dt>Shared cooldown remaining</dt><dd>{adDiagnostics.interstitialCooldownRemainingMs === null ? 'Unavailable' : `${Math.ceil(adDiagnostics.interstitialCooldownRemainingMs / 1000)} seconds`}</dd>
              </dl>
              <p className="mt-2 text-xs text-[#6B7280]">Platform: {adDiagnostics.platform ?? 'web'}. Placement: {adDiagnostics.placement}.</p>
              <p className="mt-2 text-xs text-[#6B7280] break-words">Banner blockers: {adDiagnostics.bannerBlockers.join(', ') || 'none'}.</p>
              {adDiagnostics.device === 'advertising-id-unavailable' && (
                <p className="mt-2 text-xs text-[#6B7280]">Median did not return a usable advertising ID. This phone cannot be matched to its AdMob test-device registration, so ad requests remain blocked.</p>
              )}
              {adDiagnostics.device === 'phone-session-authorization-required' && (
                <p className="mt-2 text-xs text-[#6B7280]">Median omitted the advertising ID and this account has no approved test-phone login session. Device authorization is required; native ad requests remain blocked.</p>
              )}
              {adDiagnostics.device === 'registered-phone-session' && (
                <p className="mt-2 text-xs text-[#6B7280]">Authorized using your confirmed test phone’s verified login session because Median omitted its advertising ID. This does not confirm Google test mode. Signing out requires reauthorization.</p>
              )}
              <p className="mt-2 text-xs text-[#6B7280]">Current blockers include Settings itself. Before Settings records the last underlying screen, not this dialog. Settings pauses native banners. Close Settings to test the landing page. Request sent records a command during this session; Google ad display is not confirmed.</p>
            </section>
          )}

          {/* Profile */}
          <section>
            <h3 className="text-sm font-bold text-[#1A1B23] mb-2">Profile</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px_auto]">
              <div>
                <label htmlFor="settings-nickname" className="block text-xs font-semibold text-[#6B7280] mb-1">Nickname</label>
                <input
                  id="settings-nickname"
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={30}
                  className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none bg-[#F9FAFB] text-sm"
                  placeholder="Your nickname"
                />
              </div>
              <div>
                <label htmlFor="settings-car-number" className="block text-xs font-semibold text-[#6B7280] mb-1">Car Number</label>
                <input
                  id="settings-car-number"
                  type="text"
                  value={carNumber}
                  onChange={(e) => setCarNumber(e.target.value)}
                  maxLength={12}
                  className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none bg-[#F9FAFB] text-sm"
                  placeholder="#88M"
                />
              </div>
              <button
                onClick={handleSaveProfile}
                disabled={saving}
                className="self-end bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </section>

          {/* Subscription */}
          <AnalyticsPrivacyControl />
          <section>
            <h3 className="text-sm font-bold text-[#1A1B23] mb-2">Subscription</h3>
            {phase2027 ? <React.Suspense fallback={<p role="status">Loading subscription management…</p>}><Subscription2027Settings key={user.id} userId={user.id} variant="account" /></React.Suspense> :
            <div className="rounded-xl border border-[#E5E7EB] p-4 bg-[#F9FAFB]">
              {subLoading ? (
                <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                  <span className="h-4 w-4 rounded-full border-2 border-[#00A8E8]/30 border-t-[#00A8E8] animate-spin" aria-hidden="true" />
                  Loading subscription…
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-[#6B7280]">Current plan</span>
                    {planBadge}
                  </div>

                  <p className="text-xs text-[#9CA3AF] mt-2">
                    {account?.label === 'Admin'
                      ? 'Admin full access — all features unlocked.'
                      : account?.label === 'Teams'
                      ? 'Your Teams membership is active.'
                      : account?.label === 'Pro'
                      ? 'Your Pro membership is active.'
                      : 'You are on the free Rookie plan.'}
                  </p>

                  {/* Plan feature summary (display only). */}
                  {account?.label === 'Teams' && (
                    <ul className="text-xs text-[#6B7280] mt-2 space-y-1 list-disc pl-4">
                      <li>Everything in Pro</li>
                      <li>Unlimited cars &amp; classes for your team</li>
                      <li>All Pro features across your vehicles</li>
                    </ul>
                  )}
                  {account?.label === 'Pro' && (
                    <ul className="text-xs text-[#6B7280] mt-2 space-y-1 list-disc pl-4">
                      <li>Save unlimited race-day setups</li>
                      <li>AI handling feedback &amp; suggestions</li>
                      <li>Ad-free experience</li>
                    </ul>
                  )}

                  {subError && (
                    <div className="mt-3 px-3 py-2 rounded-lg text-xs bg-red-50 text-red-700 border border-red-200">
                      {subError}
                    </div>
                  )}

                  {!isNativeApp && <Link to="/pricing" onClick={onClose} className="mt-3 inline-block text-sm font-semibold text-[#00A8E8] underline">View Plans and included features</Link>}
                  {/* Admin keeps full access and is never shown upgrade/cancel. */}
                  {account?.label !== 'Admin' && (
                    hideExternalPayments ? (
                      <div className="mt-4 rounded-lg border border-[#D7EEF8] bg-[#F3FBFE] px-3 py-2 text-xs font-semibold text-[#1A1B23]">
                        <NativeSubscriptionControls key={user.id} userId={user.id} />
                      </div>
                    ) : (
                    <>
                      {/* PRIMARY: Upgrade Subscription → Rookie / Pro / Team selection page. */}
                      <a
                        href="/pricing"
                        className="mt-4 block text-center w-full bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors"
                      >
                        {account?.label === 'Teams' ? 'View Subscription' : account?.label === 'Pro' ? 'Upgrade to Teams' : 'Upgrade Subscription'}
                      </a>

                      {account?.row?.subscription_source === 'revenuecat' && (
                        <p className="mt-2 text-xs text-[#6B7280]">
                          Manage or cancel this subscription in the Apple App Store or Google Play account where you purchased it.
                          {nativeSubscriptionManagementUrl(null, account.row.revenuecat_store || 'unknown') && <>{' '}
                            <a href={nativeSubscriptionManagementUrl(null, account.row.revenuecat_store || 'unknown')!} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#00A8E8] underline">Manage store subscription</a>
                          </>}
                          {' '}Canceling renewal normally retains paid access until expiration; it does not immediately switch you to Rookie.
                        </p>
                      )}

                      {/* SECONDARY (smaller link): Cancel Subscription — shown for
                          ALL paid members (Pro AND Teams). Previously this was gated
                          on a Stripe customer id, which hid the link for Teams users
                          whose plan wasn't tied to a Stripe customer record. Confirms,
                          then routes through the existing Stripe billing portal where
                          the cancellation is processed. Once Stripe reports the
                          subscription inactive, the app falls back to Rookie
                          automatically (deriveAccountStatus). */}
                      {(account?.row?.subscription_source !== 'revenuecat' && (hasStripeCustomer || account?.label === 'Pro' || account?.label === 'Teams')) && (
                        <button
                          onClick={() => { setSubError(''); setCancelConfirmOpen(true); }}
                          disabled={portalLoading}
                          className="mt-2 mx-auto block text-xs text-[#9CA3AF] hover:text-red-600 underline underline-offset-2 transition-colors disabled:opacity-50"
                        >
                          {portalLoading ? 'Opening…' : 'Cancel Subscription'}
                        </button>
                      )}
                    </>
                    )
                  )}
                </>
              )}
            </div>}
          </section>

          <section>
            <h3 className="text-sm font-bold text-[#1A1B23] mb-2">Support</h3>
            <Link
              to="/support"
              onClick={onClose}
              className="block rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-sm font-semibold text-[#00A8E8] hover:border-[#00A8E8]/40 hover:bg-[#00A8E8]/5 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
            >
              Contact Support
            </Link>
            <p className="text-xs text-[#9CA3AF] mt-2">
              {isMedianIOSApp
                ? 'For technical support, privacy, or data requests.'
                : 'For account, billing, privacy, or data requests.'}
            </p>
            <p className="text-xs text-[#9CA3AF] mt-2">
              <Link to="/privacy-policy" onClick={onClose} className="text-[#00A8E8] underline-offset-2 hover:underline">Privacy Policy</Link>
              {' '}includes information about native advertising. Essential-cookie choices do not grant advertising consent.
            </p>
            {nativeAds?.canRequestConsent?.() && (
              <div className="mt-2">
                <button
                  type="button"
                  disabled={requestingAdPrivacy}
                  onClick={async () => {
                    setRequestingAdPrivacy(true);
                    setAdPrivacyMessage('');
                    try {
                      const status = await nativeAds.requestConsent();
                      setAdPrivacyMessage(status === 'unverified'
                        ? 'The consent check completed. Advertising permission remains unverified.'
                        : 'The advertising consent check is unavailable right now.');
                    } catch {
                      setAdPrivacyMessage('The advertising consent check is unavailable right now.');
                    } finally { setRequestingAdPrivacy(false); }
                  }}
                  className="text-sm font-semibold text-[#00A8E8] underline-offset-2 hover:underline disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                >
                  {requestingAdPrivacy ? 'Checking advertising consent…' : 'Check advertising consent'}
                </button>
                <p className="text-xs text-[#9CA3AF] mt-2">This app version cannot reopen saved advertising choices.</p>
                {adPrivacyMessage && <p role="status" className="text-xs text-[#9CA3AF] mt-2">{adPrivacyMessage}</p>}
              </div>
            )}
          </section>

          <section>
            <h3 className="text-sm font-bold text-[#1A1B23] mb-2">Account deletion</h3>
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-xs text-red-800">
                {isMedianIOSApp
                  ? 'Permanently delete your OnlyFast account and app data.'
                  : 'Permanently delete your OnlyFast account and app data. This does not cancel any active Stripe, Apple, or Google subscription, so manage billing first or contact support.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteError('');
                  setDeleteConfirmText('');
                  setDeleteConfirmOpen(true);
                }}
                className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                Delete Account
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* DELETE ACCOUNT CONFIRMATION */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Delete account">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h4 className="text-lg font-bold text-[#1A1B23] mb-2">Delete your account?</h4>
            <p className="text-sm text-[#374151]">
              This permanently deletes your OnlyFast account, saved setups, schedule, parts,
              shared setup links, and usage records.
            </p>
            {!isMedianIOSApp && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Deleting your account does not cancel an active Stripe, Apple, or Google subscription. Manage or cancel billing first, or contact {SUPPORT_EMAIL}.
              </p>
            )}
            <label htmlFor="delete-account-confirm" className="mt-4 block text-xs font-semibold text-[#6B7280]">
              Type DELETE to confirm
            </label>
            <input
              id="delete-account-confirm"
              type="text"
              value={deleteConfirmText}
              onChange={(e) => {
                setDeleteConfirmText(e.target.value);
                if (deleteError) setDeleteError('');
              }}
              disabled={deleteLoading}
              className="mt-1 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500 disabled:opacity-60"
              autoComplete="off"
            />
            {deleteError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => {
                  if (deleteLoading) return;
                  setDeleteConfirmOpen(false);
                  setDeleteConfirmText('');
                  setDeleteError('');
                }}
                disabled={deleteLoading}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8] disabled:opacity-50"
              >
                Keep Account
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deleteLoading || deleteConfirmText.trim() !== 'DELETE'}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                {deleteLoading ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCEL SUBSCRIPTION CONFIRMATION */}
      {cancelConfirmOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Cancel subscription">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h4 className="text-lg font-bold text-[#1A1B23] mb-2">Cancel your subscription?</h4>
            <p className="text-sm text-[#374151]">
              You'll be taken to the secure billing portal to confirm cancellation.
              Opening the portal does not cancel your subscription. If you cancel auto-renewal, paid access continues until your current billing period ends.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setCancelConfirmOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              >
                Keep Subscription
              </button>
              <button
                onClick={() => { setCancelConfirmOpen(false); handleManageBilling(); }}
                disabled={portalLoading}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                Cancel Subscription
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

  );
};

export default SettingsModal;
