import { useAnalyticsVisibility } from '@/hooks/useAnalyticsVisibility';
import { deferredFeatureExport } from './DeferredFeature';
import { trackEvent } from '@/lib/analytics';
import { useMembershipRevision } from '@/hooks/useMembershipRevision';
import LockedFeatureNotice from './LockedFeatureNotice';
import React, { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { nativeAds } from '@/lib/nativeAds';
import { supabase } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';
import {
  getEffectiveTier,
  readMembership,
  checkSetupAssistPermission,
} from '@/lib/membership';
import { ONLYLAPS_SESSION_LINK_CHANGED_EVENT } from '@/lib/onlylapsSessionScope';
import { EXPANDED_CLASS_CONFIGS } from '@/lib/setupLibrary';
import { ROAD_TRACK_ZONES, readRoadHandling, roadHandlingLabel } from '@/lib/roadTrackFeedback';

interface HandlingFeedbackProps {
  entryHandling: string;
  midHandling: string;
  exitHandling: string;
  setupData: Record<string, string>;
  raceClass: string;
  /** Current signed-in user (null when not signed in). */
  user?: User | null;
  /**
   * Stable per-race-weekend grouping key (the saved setup_name). Used as the
   * usage scope for the Rookie "1 Setup Assist per race weekend" limit. When
   * empty/undefined the race weekend hasn't been saved yet.
   */
  raceWeekendKey?: string;
  /** Exact public.race_setups.id for the active saved session. */
  onlyfastSessionId?: string;
  /** Same experimental test-account gate used by the telemetry link card. */
  onlyLapsTelemetryEnabled?: boolean;
  trackTraceTelemetryEnabled?: boolean;
  offroad?: {
    draft: Record<string, string>;
    customFields: Record<string, string>;
    summary: React.ReactNode;
    completion: { filledFields: number; totalFields: number };
    telemetryAvailable: boolean;
  };
}

interface BetaTelemetryDebug {
  linked: boolean;
  context_loaded: boolean;
  context_used: boolean;
  telemetry_evidence_referenced: boolean;
  measured_fact_count: number;
  corner_count: number;
  sector_count: number;
  analysis_available: boolean;
  character_count: number;
  truncated: boolean;
  fallback_reason: string | null;
}

function readBetaTelemetryDebug(value: unknown): BetaTelemetryDebug | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const debug = value as Record<string, unknown>;
  if (
    typeof debug.linked !== 'boolean' ||
    typeof debug.context_loaded !== 'boolean' ||
    typeof debug.context_used !== 'boolean' ||
    typeof debug.telemetry_evidence_referenced !== 'boolean'
  ) {
    return null;
  }
  const number = (key: string) =>
    typeof debug[key] === 'number' && Number.isFinite(debug[key])
      ? Number(debug[key])
      : 0;
  return {
    linked: debug.linked,
    context_loaded: debug.context_loaded,
    context_used: debug.context_used,
    telemetry_evidence_referenced:
      debug.telemetry_evidence_referenced,
    measured_fact_count: number('measured_fact_count'),
    corner_count: number('corner_count'),
    sector_count: number('sector_count'),
    analysis_available: debug.analysis_available === true,
    character_count: number('character_count'),
    truncated: debug.truncated === true,
    fallback_reason:
      typeof debug.fallback_reason === 'string'
        ? debug.fallback_reason
        : null,
  };
}

function telemetryReasonLabel(reason: string | null): string {
  const labels: Record<string, string> = {
    feature_gate_disabled: 'feature gate disabled',
    no_active_session: 'no active saved session',
    no_link: 'no linked session',
    ownership_failed: 'ownership validation failed',
    context_query_failed: 'telemetry query failed',
    no_valid_laps: 'no valid lap metrics',
    no_measured_metrics: 'no usable measured metrics',
    formatting_failed: 'telemetry formatting failed',
    context_empty: 'formatted telemetry was empty',
  };
  return reason ? labels[reason] || reason.replace(/_/g, ' ') : 'unknown';
}

const HandlingFeedback: React.FC<HandlingFeedbackProps> = ({
  entryHandling,
  midHandling,
  exitHandling,
  setupData,
  raceClass,
  user,
  raceWeekendKey,
  onlyfastSessionId,
  onlyLapsTelemetryEnabled = false,
  trackTraceTelemetryEnabled = false,
  offroad,
}) => {
  useMembershipRevision();
  const [suggestions, setSuggestions] = useState('');
  const [suggestionsReady, setSuggestionsReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [whatIfMode, setWhatIfMode] = useState(false);
  const [whatIfQuestion, setWhatIfQuestion] = useState('');
  const [whatIfResponse, setWhatIfResponse] = useState('');
  const [whatIfLoading, setWhatIfLoading] = useState(false);
  const [whatIfReady, setWhatIfReady] = useState(false);
  const previousOffroadSuggestion = useRef('');
  const assistAdScope = useRef({ userId: user?.id, raceWeekendKey, onlyfastSessionId });
  const completedAssistAds = useRef<{ suggestions?: string; whatIf?: string }>({});
  const pendingAssistAd = useRef<ReturnType<typeof nativeAds.beginSetupAssistDismissal>>(null);
  useLayoutEffect(() => {
    assistAdScope.current = { userId: user?.id, raceWeekendKey, onlyfastSessionId };
    completedAssistAds.current = {};
    pendingAssistAd.current = null;
    return () => { completedAssistAds.current = {}; pendingAssistAd.current = null; };
  }, [user?.id, raceWeekendKey, onlyfastSessionId]);
  useLayoutEffect(() => {
    if (loading || whatIfLoading) return nativeAds.suspend();
  }, [loading, whatIfLoading]);
  useLayoutEffect(() => {
    if (loading || whatIfLoading || !pendingAssistAd.current) return;
    const ticket = pendingAssistAd.current;
    pendingAssistAd.current = null;
    nativeAds.completeSetupAssistDismissal(ticket);
  }, [suggestions, whatIfResponse, loading, whatIfLoading]);
  const dismissAssistResult = (kind: 'suggestions' | 'whatIf') => {
    // Reading and generating the answer never depends on ad availability. The
    // ordinary interstitial opportunity begins only at an explicit dismissal.
    const owner = completedAssistAds.current[kind];
    delete completedAssistAds.current[kind];
    if (!loading && !whatIfLoading && owner && owner === user?.id) {
      pendingAssistAd.current = nativeAds.beginSetupAssistDismissal(owner);
    }
    if (kind === 'suggestions') { setSuggestions(''); setSuggestionsReady(false); }
    else { setWhatIfResponse(''); setWhatIfReady(false); }
  };
  // Inline notice surfaced when a Rookie hits the per-race-weekend assist limit
  // (or when they need to save the race weekend first to track the free assist).
  const [assistNotice, setAssistNotice] = useState('');
  const [telemetryStatus, setTelemetryStatus] = useState<{
    state: 'loading' | 'available' | 'no_metrics' | 'none' | 'unavailable';
    displayName: string | null;
  }>({ state: 'none', displayName: null });
  const [telemetryRequestDebug, setTelemetryRequestDebug] =
    useState<BetaTelemetryDebug | null>(null);
  const [telemetryStatusRefresh, setTelemetryStatusRefresh] = useState(0);
  const telemetryStatusRequestRef = useRef(0);
  const prefix = useId();

  const discipline = EXPANDED_CLASS_CONFIGS[raceClass]?.category || 'dirt_oval';
  const handlingSummary = discipline === 'road_course'
    ? ROAD_TRACK_ZONES.map(zone => ({ label: `${zone.section} ${zone.label}`, value: readRoadHandling(zone.key, setupData[zone.key]) }))
    : [{ label: 'Entry', value: entryHandling }, { label: 'Mid', value: midHandling }, { label: 'Exit', value: exitHandling }];
  const hasHandling = !!offroad || handlingSummary.some(item => !!item.value);
  const toggleWhatIf = () => setWhatIfMode(mode => !mode);
  const assistAnalytics = () => ({ car_class: raceClass, racing_discipline: discipline, telemetry_available: offroad?.telemetryAvailable ?? telemetryStatus.state === 'available' });
  const analyticsRef = useAnalyticsVisibility('setup_assist_opened', 'Setup Assist');

  const importantFields = [
    'cross_weight', 'toe', 'front_ride_height', 'rear_ride_height', 'stagger',
    'rf_caster', 'rf_camber', 'rf_pressure', 'rf_spring',
    'lf_caster', 'lf_camber', 'lf_pressure', 'lf_spring',
    'lr_pressure', 'lr_spring', 'rr_pressure', 'rr_spring',
    'lr_trailing_arm', 'rr_trailing_arm', 'panhard_bar',
  ];
  const filledCount = offroad?.completion.filledFields ?? importantFields.filter(f => setupData[f] && setupData[f].trim() !== '').length;
  const totalFields = offroad?.completion.totalFields ?? importantFields.length;
  const completionPct = Math.round((filledCount / totalFields) * 100);

  useEffect(() => {
    const handleLinkChanged = (event: Event) => {
      const changedSessionId = (
        event as CustomEvent<{ onlyfastSessionId?: string }>
      ).detail?.onlyfastSessionId;
      if (changedSessionId === onlyfastSessionId) {
        setTelemetryStatusRefresh((value) => value + 1);
      }
    };
    window.addEventListener(
      ONLYLAPS_SESSION_LINK_CHANGED_EVENT,
      handleLinkChanged,
    );
    return () => {
      window.removeEventListener(
        ONLYLAPS_SESSION_LINK_CHANGED_EVENT,
        handleLinkChanged,
      );
    };
  }, [onlyfastSessionId]);

  useEffect(() => {
    const requestVersion = ++telemetryStatusRequestRef.current;
    if (!onlyLapsTelemetryEnabled && !trackTraceTelemetryEnabled) return;
    if (!onlyfastSessionId) {
      setTelemetryStatus({ state: 'none', displayName: null });
      return;
    }

    setTelemetryStatus({ state: 'loading', displayName: null });
    const loadStatus = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) throw new Error('Missing session');
        const { data, error } = await supabase.functions.invoke(
          trackTraceTelemetryEnabled ? 'track-trace-setup-context' : 'get-onlylaps-setup-context',
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            body: {
              onlyfast_session_id: onlyfastSessionId,
              status_only: true,
            },
          },
        );
        if (
          telemetryStatusRequestRef.current !== requestVersion
        ) {
          return;
        }
        if (error) throw error;
        if (
          data?.linked === true &&
          data?.context_loaded === true &&
          data?.usable_measured_facts === true
        ) {
          setTelemetryStatus({
            state: 'available',
            displayName:
              typeof data.display_name === 'string'
                ? data.display_name
                : 'Timing Session',
          });
        } else if (data?.linked === true) {
          setTelemetryStatus({
            state: 'no_metrics',
            displayName:
              typeof data.display_name === 'string'
                ? data.display_name
                : null,
          });
        } else {
          setTelemetryStatus({ state: 'none', displayName: null });
        }
      } catch {
        if (telemetryStatusRequestRef.current === requestVersion) {
          setTelemetryStatus({
            state: 'unavailable',
            displayName: null,
          });
        }
      }
    };
    void loadStatus();

    return () => {
      if (telemetryStatusRequestRef.current === requestVersion) {
        telemetryStatusRequestRef.current += 1;
      }
    };
  }, [
    onlyLapsTelemetryEnabled,
    trackTraceTelemetryEnabled,
    onlyfastSessionId,
    telemetryStatusRefresh,
  ]);

  const pendingRequestIds = useRef(new Map<string, string>());
  const requestIdentity = (payload: Record<string, unknown>) => {
    const key = JSON.stringify({ userId: user?.id, ...payload });
    let id = pendingRequestIds.current.get(key);
    if (!id) { id = crypto.randomUUID(); pendingRequestIds.current.set(key, id); }
    return { request_id: id, request_key: key };
  };

  const gateAssist = async () => {
    setAssistNotice('');
    if (!user || !onlyfastSessionId) {
      setAssistNotice(offroad ? 'Save this stage first to use Setup Assist.' : 'Save your race weekend first to use your free Setup Assist for it.');
      return { allowed: false, key: '' };
    }
    // The server resolves ownership, immutable weekend identity and quota.
    // A retry must reach it even when a previous response was lost.
    return { allowed: true, key: onlyfastSessionId };
  };

  // Try to extract a useful, user-visible error message from a
  // supabase.functions.invoke() failure. The real backend message is buried
  // on `error.context` (a Response) — we await its body to surface it.
  // We ALSO recognise the generic client-side "Failed to send a request to
  // the Edge Function" message, which the supabase-js SDK throws whenever it
  // can't reach the function at all (overwhelmingly: function isn't deployed
  // to your project, hence a 404 on the OPTIONS preflight or POST).
  const describeInvokeError = async (
    error: any
  ): Promise<{ detail: string; likelyNotDeployed: boolean; status?: number }> => {
    let detail = error?.message || 'Unknown error';
    let status: number | undefined;
    try {
      const ctx = error?.context;
      if (ctx) {
        if (typeof ctx.status === 'number') status = ctx.status;
        if (typeof ctx.text === 'function') {
          const txt = await ctx.text();
          try {
            const parsed = JSON.parse(txt);
            if (parsed?.error) detail = String(parsed.error);
            else if (txt) detail = txt.slice(0, 300);
          } catch {
            if (txt) detail = txt.slice(0, 300);
          }
        }
      }
    } catch { /* ignore */ }

    const msg = String(detail).toLowerCase();
    const likelyNotDeployed =
      status === 404 ||
      msg.includes('failed to send a request') ||
      msg.includes('failed to fetch') ||
      msg.includes('function not found') ||
      msg.includes('not found');

    return { detail, likelyNotDeployed, status };
  };

  const buildErrorMessage = (
    diag: { detail: string; likelyNotDeployed: boolean; status?: number }
  ) => {
    const head = diag.likelyNotDeployed
      ? 'Setup Assist can\'t reach the AI service because the get-suggestions edge function does not appear to be deployed to your database project yet.'
      : 'Setup Assist could not reach the AI service.';
    const lines = [
      head,
      '',
      `Details: ${diag.detail}${diag.status ? ` (HTTP ${diag.status})` : ''}`,
      '',
    ];
    if (diag.likelyNotDeployed) {
      lines.push(
        'To fix this — full step-by-step is in DEPLOY_AI_FUNCTION.md at the project root.',
        '',
        'Quick version:',
        import.meta.env.ONLYFAST_2027_PREVIEW
          ? 'Testing AI is not configured. Contact the testing environment operator.'
          : '1. Open https://supabase.com/dashboard/project/thpyjvwtfvfxiufchrxn/functions',
        '2. Deploy a new function named exactly "get-suggestions" (Verify JWT: ON)',
        '3. Deploy the repository function folder so its required _shared modules are bundled; do not paste index.ts by itself',
        '4. Project Settings > Edge Functions > Secrets > add OPENAI_API_KEY and SUPABASE_SERVICE_ROLE_KEY',
        '',
        'Note: GPS / weather autofill no longer needs an edge function — it now calls Open-Meteo directly from the browser.'
      );

    } else {
      lines.push(
        'If this says "OPENAI_API_KEY is not configured", add the secret in your database project: Project Settings → Edge Functions → Secrets → OPENAI_API_KEY.',
        'If this says the OpenAI request failed, check that your OPENAI_API_KEY has credits and access to gpt-4o-mini.'
      );
    }
    return lines.join('\n');
  };

  const getSuggestions = async () => {
    if (offroad && (loading || whatIfLoading)) return;
    const adScope = assistAdScope.current;
    // Enforce the per-race-weekend assist limit BEFORE doing anything else.
    const gate = await gateAssist();
    if (!gate.allowed) return;

    setLoading(true);
    setSuggestions('');
    setSuggestionsReady(false);
    delete completedAssistAds.current.suggestions;
    setTelemetryRequestDebug(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        setSuggestions('Sign in to use OnlyFast Setup Assist.');
        setLoading(false);
        return;
      }
      const request = offroad ? { discipline, raceClass, offroadDraft: offroad.draft, offroadCustomFields: offroad.customFields }
        : { discipline, raceClass, currentSetup: setupData, entry_handling: entryHandling, mid_handling: midHandling, exit_handling: exitHandling };
      const identity = requestIdentity({ session: onlyfastSessionId, ...request });
      trackEvent('setup_assist_requested', assistAnalytics());
      const { data, error } = await supabase.functions.invoke('get-suggestions', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: {
          ...request,
          request_id: identity.request_id,
          onlyfast_session_id: onlyfastSessionId,
        }
      });
      if (data?.suggestion) {
        if (!error && typeof data.suggestion === 'string' && data.suggestion.trim()) trackEvent('setup_assist_completed', assistAnalytics(), 'assist:' + identity.request_id);
        else trackEvent('setup_assist_failed', assistAnalytics());
        pendingRequestIds.current.delete(identity.request_key);
        setSuggestions(data.suggestion);
        setSuggestionsReady(true);
        if (offroad && !error && typeof data.suggestion === 'string') previousOffroadSuggestion.current = data.suggestion;
        if (!error && typeof data.suggestion === 'string' && data.suggestion.trim() && adScope === assistAdScope.current) {
          completedAssistAds.current.suggestions = adScope.userId;
        }
        setTelemetryRequestDebug(
          (onlyLapsTelemetryEnabled || trackTraceTelemetryEnabled)
            ? readBetaTelemetryDebug(data.telemetry_debug)
            : null,
        );
      } else if (error) {
        const diag = await describeInvokeError(error);
        trackEvent('setup_assist_failed', assistAnalytics());
        if (diag.status === 429) trackEvent('setup_assist_limit_reached', assistAnalytics());
        // eslint-disable-next-line no-console
        console.error('[get-suggestions] invoke failed:', error, diag);
        if (diag.status === 400 || diag.status === 429) {
          setAssistNotice(diag.detail);
          setSuggestions(diag.detail);
        } else {
          setSuggestions(buildErrorMessage(diag));
        }
      } else {
        trackEvent('setup_assist_failed', assistAnalytics());
        setSuggestions('No response from the suggestion service. Please try again.');
      }
    } catch (e: any) {
      // eslint-disable-next-line no-console
      console.error('[get-suggestions] threw:', e);
      trackEvent('setup_assist_failed', assistAnalytics());
      const diag = await describeInvokeError(e);
      setSuggestions(buildErrorMessage(diag));
    }
    setLoading(false);
  };

  const askWhatIf = async () => {
    const adScope = assistAdScope.current;
    if (!whatIfQuestion.trim() || (offroad && (loading || whatIfLoading))) return;

    // What-If is part of Setup Assist — gate it through the same limit/scope.
    const gate = await gateAssist();
    if (!gate.allowed) return;

    setWhatIfLoading(true);
    setWhatIfResponse('');
    setWhatIfReady(false);
    delete completedAssistAds.current.whatIf;
    setTelemetryRequestDebug(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        setWhatIfResponse('Sign in to use OnlyFast Setup Assist.');
        setWhatIfLoading(false);
        return;
      }
      const request = offroad ? { discipline, raceClass, offroadDraft: offroad.draft, offroadCustomFields: offroad.customFields,
        previousSetupAssist: previousOffroadSuggestion.current || undefined }
        : { discipline, raceClass, currentSetup: setupData, entry_handling: entryHandling, mid_handling: midHandling, exit_handling: exitHandling };
      const identity = requestIdentity({ session: onlyfastSessionId, ...request, question: whatIfQuestion.trim() });
      trackEvent('setup_assist_requested', assistAnalytics());
      const { data, error } = await supabase.functions.invoke('get-suggestions', {
        headers: { Authorization: `Bearer ${accessToken}` },
        body: {
          ...request,
          whatIfQuestion: whatIfQuestion.trim(),
          request_id: identity.request_id,
          onlyfast_session_id: onlyfastSessionId,
        }
      });
      if (data?.suggestion) {
        if (!error && typeof data.suggestion === 'string' && data.suggestion.trim()) trackEvent('setup_assist_completed', assistAnalytics(), 'assist:' + identity.request_id);
        else trackEvent('setup_assist_failed', assistAnalytics());
        pendingRequestIds.current.delete(identity.request_key);
        setWhatIfResponse(data.suggestion);
        setWhatIfReady(true);
        if (!error && typeof data.suggestion === 'string' && data.suggestion.trim() && adScope === assistAdScope.current) {
          completedAssistAds.current.whatIf = adScope.userId;
        }
        setTelemetryRequestDebug(
          (onlyLapsTelemetryEnabled || trackTraceTelemetryEnabled)
            ? readBetaTelemetryDebug(data.telemetry_debug)
            : null,
        );
      } else if (error) {
        const diag = await describeInvokeError(error);
        trackEvent('setup_assist_failed', assistAnalytics());
        if (diag.status === 429) trackEvent('setup_assist_limit_reached', assistAnalytics());
        // eslint-disable-next-line no-console
        console.error('[get-suggestions what-if] invoke failed:', error, diag);
        if (diag.status === 400 || diag.status === 429) {
          setAssistNotice(diag.detail);
          setWhatIfResponse(diag.detail);
        } else {
          setWhatIfResponse(buildErrorMessage(diag));
        }
      } else {
        trackEvent('setup_assist_failed', assistAnalytics());
        setWhatIfResponse('No response from the suggestion service. Please try again.');
      }
    } catch (e: any) {
      // eslint-disable-next-line no-console
      console.error('[get-suggestions what-if] threw:', e);
      trackEvent('setup_assist_failed', assistAnalytics());
      const diag = await describeInvokeError(e);
      setWhatIfResponse(buildErrorMessage(diag));
    }
    setWhatIfLoading(false);
  };



  const renderMarkdown = (text: string) => {
    return text.split('\n').map((line, i) => {
      if (line.startsWith('##')) {
        return <h4 key={i} className="text-sm font-bold text-[#00A8E8] mt-3 mb-1">{line.replace(/^#+\s*/, '')}</h4>;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return <p key={i} className="text-sm ml-3 mb-1 flex items-start gap-1"><span className="text-[#00A8E8] mt-0.5" aria-hidden="true">&#8226;</span> {line.replace(/^[-*]\s*/, '')}</p>;
      }
      if (line.trim() === '') return <div key={i} className="h-2" />;
      return <p key={i} className="text-sm mb-1">{line}</p>;
    });
  };

  return (
    <section ref={analyticsRef} id={offroad ? 'offroad-setup-assist' : undefined} tabIndex={offroad ? -1 : undefined}
      className={`bg-white rounded-2xl border border-[#E5E7EB] p-6 shadow-sm${offroad ? ' scroll-mt-48' : ''}`} aria-labelledby="setup-assist-heading"
      data-house-interstitial-unsafe={suggestionsReady || (whatIfMode && whatIfReady) ? '' : undefined}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 id="setup-assist-heading" className="text-lg font-bold text-[#1A1B23] flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 1 1 7.072 0l-.548.547A3.374 3.374 0 0 0 14 18.469V19a2 2 0 1 1-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
          OnlyFast Setup Assist
          {offroad && <span className="text-xs text-[#007DAE]">BETA</span>}
        </h3>
      </div>

      {(onlyLapsTelemetryEnabled || trackTraceTelemetryEnabled) && (
        <div
          className="text-[11px] text-[#6B7280] -mt-2 mb-3"
          role="status"
          aria-live="polite"
        >
          {telemetryStatus.state === 'available' ? (
            <>
              <span className="font-semibold text-[#00A8E8]">
                {trackTraceTelemetryEnabled ? 'OnlyFast Track Trace telemetry available' : 'OnlyLaps telemetry available'}
              </span>
              {telemetryStatus.displayName && (
                <span className="block truncate">
                  {telemetryStatus.displayName}
                </span>
              )}
            </>
          ) : telemetryStatus.state === 'no_metrics' ? (
            <>
              <span>{trackTraceTelemetryEnabled ? 'OnlyFast Track Trace telemetry linked, but no usable metrics were found' : 'OnlyLaps telemetry linked, but no usable metrics were found'}</span>
              {telemetryStatus.displayName && (
                <span className="block truncate">
                  {telemetryStatus.displayName}
                </span>
              )}
            </>
          ) : telemetryStatus.state === 'loading' ? (
            trackTraceTelemetryEnabled ? 'Checking OnlyFast Track Trace telemetry…' : 'Checking OnlyLaps telemetry…'
          ) : telemetryStatus.state === 'unavailable' ? (
            trackTraceTelemetryEnabled ? 'OnlyFast Track Trace telemetry unavailable' : 'OnlyLaps telemetry unavailable'
          ) : (
            trackTraceTelemetryEnabled ? 'No OnlyFast Track Trace telemetry linked' : 'No OnlyLaps telemetry linked'
          )}
        </div>
      )}

      {(onlyLapsTelemetryEnabled || trackTraceTelemetryEnabled) && telemetryRequestDebug && (
        <div className="text-[10px] text-[#6B7280] border border-dashed border-[#D1D5DB] bg-[#F9FAFB] rounded-md px-2.5 py-1.5 -mt-1 mb-3">
          {telemetryRequestDebug.context_used ? (
            <>
              Telemetry used: Yes
              {' · '}Measured facts: {telemetryRequestDebug.measured_fact_count}
              {' · '}Corners: {telemetryRequestDebug.corner_count}
              {' · '}Sectors: {telemetryRequestDebug.sector_count}
              {' · '}Evidence cited:{' '}
              {telemetryRequestDebug.telemetry_evidence_referenced
                ? 'Yes'
                : 'No'}
            </>
          ) : (
            <>
              Telemetry used: No
              {' · '}Reason:{' '}
              {telemetryReasonLabel(telemetryRequestDebug.fallback_reason)}
            </>
          )}
        </div>
      )}

      {/* Completion Advisory */}
      <div
        className={`rounded-lg p-3 mb-4 border ${completionPct >= 80 ? 'bg-green-50 border-green-200' : completionPct >= 40 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200'}`}
        role="region"
        aria-label="Setup completion status"
      >
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={completionPct >= 80 ? '#16a34a' : completionPct >= 40 ? '#d97706' : '#dc2626'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <div className="flex-1">
            <p className={`text-xs font-semibold ${completionPct >= 80 ? 'text-green-700' : completionPct >= 40 ? 'text-amber-700' : 'text-red-700'}`}>
              Setup Sheet {completionPct}% Complete ({filledCount}/{totalFields} fields)
            </p>
            <p className="text-xs text-[#6B7280] mt-0.5">
              For the most complete and accurate assessment, all fields should be filled out on the setup sheet.
            </p>
          </div>
        </div>
        {/* Accessible progress bar */}
        <div className="mt-2 w-full bg-gray-200 rounded-full h-1.5" role="progressbar" aria-valuenow={completionPct} aria-valuemin={0} aria-valuemax={100} aria-label={`Setup completion: ${completionPct}%`}>
          <div
            className={`h-1.5 rounded-full transition-all ${completionPct >= 80 ? 'bg-green-500' : completionPct >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Handling Summary */}
      {offroad ? offroad.summary : <div className={`grid ${discipline === 'road_course' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3'} gap-3 mb-4`} role="group" aria-label="Current handling feedback">
        {handlingSummary.map(item => (
          <div key={item.label} className="bg-[#F9FAFB] rounded-lg p-3 text-center border border-[#E5E7EB]">
            <p className="text-xs text-[#6B7280] uppercase tracking-wider mb-1">{item.label}</p>
            <p className={`text-sm font-bold ${
              item.value === 'loose' || item.value === 'oversteer' || item.value === 'over_geared' ? 'text-red-600' :
              item.value === 'tight' || item.value === 'understeer' || item.value === 'under_geared' ? 'text-blue-600' :
              item.value === 'perfect' ? 'text-green-700' :
              'text-[#9CA3AF]'
            }`}>
              {item.value ? discipline === 'road_course' ? roadHandlingLabel(item.value) : item.value.charAt(0).toUpperCase() + item.value.slice(1) : 'Not Set'}
              {/* Non-color cue */}
              {item.value && (
                <span className="ml-1 text-xs font-normal" aria-hidden="true">
                  {item.value === 'loose' || item.value === 'oversteer' ? '~' : item.value === 'tight' || item.value === 'understeer' ? '|' : item.value === 'perfect' ? '+' : ''}
                </span>
              )}
            </p>
          </div>
        ))}
      </div>}

      {/* Get Suggestions Button */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={getSuggestions}
          disabled={loading || !hasHandling || (!!offroad && whatIfLoading)}
          className="flex-1 bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
          aria-busy={loading}
          aria-describedby={!hasHandling ? 'no-handling-hint' : undefined}
        >
          {loading ? (
            <>
              <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Analyzing...
            </>
          ) : (
            <>
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 1 1 7.072 0l-.548.547A3.374 3.374 0 0 0 14 18.469V19a2 2 0 1 1-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
              Get Setup Suggestions
            </>
          )}
        </button>
        <button
          onClick={toggleWhatIf}
          aria-expanded={whatIfMode}
          aria-controls="what-if-panel"
          className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors border flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2 ${
            whatIfMode 
              ? 'bg-[#00A8E8]/10 text-[#00A8E8] border-[#00A8E8]/30' 
              : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB] hover:text-[#1A1B23] hover:border-[#00A8E8]/30'
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          What If?
        </button>
      </div>

      {/* Assist limit / scope notice (Rookie). Clear upgrade prompt — no AI call ran. */}
      {assistNotice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-2.5 text-sm font-medium flex items-start gap-2 mb-4" role="status" aria-live="polite">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-shrink-0 mt-0.5">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <LockedFeatureNotice message={assistNotice} onDismiss={() => setAssistNotice('')} />
        </div>
      )}

      {!hasHandling && (
        <p id="no-handling-hint" className="text-sm text-[#6B7280] text-center py-2">
          Set handling feedback on the track diagram above to get AI suggestions
        </p>
      )}

      {/* Suggestions */}
      {suggestions && (
        <div className="bg-[#00A8E8]/5 border border-[#00A8E8]/20 rounded-xl p-4 mb-4" role="region" aria-label="AI setup suggestions" aria-live="polite">
          <div className="prose prose-sm max-w-none text-[#4B5563]">
            {renderMarkdown(suggestions)}
          </div>
          {suggestionsReady && !loading && !whatIfLoading && (
            <button type="button" onClick={() => dismissAssistResult('suggestions')} className="mt-3 text-sm font-medium text-[#00A8E8] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] rounded">Dismiss result</button>
          )}
        </div>
      )}

      {/* What-If Mode */}
      {suggestionsReady && !offroad && (
        <button type="button" onClick={toggleWhatIf} aria-expanded={whatIfMode} aria-controls="what-if-panel"
          className="mb-4 px-4 py-2.5 rounded-lg text-sm font-medium border border-[#00A8E8]/30 text-[#00A8E8] bg-[#00A8E8]/10 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2">
          What If?
        </button>
      )}
      {whatIfMode && (
        <div id="what-if-panel" className="border border-[#00A8E8]/20 rounded-xl p-4 bg-[#F9FAFB]">
          <h4 className="text-sm font-bold text-[#1A1B23] mb-2 flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            Ask "What If I Change..."
          </h4>
          <p className="text-xs text-[#6B7280] mb-3">
            {offroad ? 'Explore one hypothetical adjustment using this stage’s setup and terrain feedback. Your setup values stay as entered.'
              : <>Ask the AI what would happen to your car's handling if you changed a specific setting.
                Example: "What if I add 2 degrees of caster to the right front?" or "What if I soften the right rear spring by 25 lbs?"</>}
          </p>
          <div className="flex gap-2">
            <label htmlFor={`${prefix}-whatif`} className="sr-only">What-if question</label>
            <input
              id={`${prefix}-whatif`}
              type="text"
              maxLength={offroad ? 1500 : undefined}
              value={whatIfQuestion}
              onChange={(e) => setWhatIfQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askWhatIf()}
              className={`flex-1 px-3 py-2.5 border border-[#E5E7EB] rounded-lg focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8] outline-none transition-all text-[#1A1B23] bg-white text-sm placeholder-[#9CA3AF]${offroad ? ' min-w-0' : ''}`}
              placeholder={offroad ? raceClass === 'Class 10' ? 'What if we reduce rear droop?' : 'What if we decrease rear rebound damping?' : 'What if I changed the right rear spring to 200 lbs?'}
            />
            <button
              onClick={askWhatIf}
              disabled={whatIfLoading || !whatIfQuestion.trim() || (!!offroad && loading)}
              className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-4 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
              aria-busy={whatIfLoading}
            >
              {whatIfLoading ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : 'Ask'}
            </button>
          </div>

          {whatIfResponse && (
            <div className="bg-white border border-[#00A8E8]/20 rounded-xl p-4 mt-3" role="region" aria-label="What-if analysis result" aria-live="polite">
              <div className="prose prose-sm max-w-none text-[#4B5563]">
                {renderMarkdown(whatIfResponse)}
              </div>
              {whatIfReady && !loading && !whatIfLoading && (
                <button type="button" onClick={() => dismissAssistResult('whatIf')} className="mt-3 text-sm font-medium text-[#00A8E8] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] rounded">Dismiss result</button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default deferredFeatureExport(HandlingFeedback, 'Setup Assist');
