import { useLocation, useNavigate } from 'react-router-dom';
import { trackEvent, trackScreen, setAnalyticsRacingContext } from '@/lib/analytics';
import { useMembershipRevision } from '@/hooks/useMembershipRevision';
import { useSetupPolicies2027, useTestingAccountAccess, testingClassReadOnly } from '@/hooks/useTestingAccountAccess';
import LockedFeatureNotice from './LockedFeatureNotice';
import { setupClassLabel, EXPANDED_CLASS_CONFIGS } from '@/lib/setupLibrary';
import { ROAD_TRACK_KEYS, emptyRoadTrackFeedback } from '@/lib/roadTrackFeedback';
import CustomCarSetupForm, { useCustomCarTemplate } from './CustomCarSheet';
import { CUSTOM_CAR, CUSTOM_SHEET_KEY, customSheetFromRow, readCustomSheet, snapshotCustomSheet, emptyCustomSheet } from '@/lib/customCar';
import { areSetupSheetsCompatible, isDevelopmentClass } from '@/lib/setupLibrary';
import { canAccessSetupClass } from '@/lib/setupLibraryAccess';
import { buildLibraryCustomFields, libraryFieldsFromRow, SETUP_LIBRARY_KEY, buildDirtCustomFields, dirtColumnProjection, isLegacyRefinedDirtClass } from '@/lib/setupLibraryStorage';
import React, { useState, useEffect, useLayoutEffect, useCallback, useId, useRef } from 'react';
import { isMedianIOSApp } from '@/lib/paymentVisibility';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';
import TrackInfoSection from './TrackInfoSection';
import ChassisSetupForm from './ChassisSetupForm';
import DirtOvalTrack from './DirtOvalTrack';
import RoadCourseTrack from './RoadCourseTrack';
import PavementOvalTrack from './PavementOvalTrack';
import { deferredFeature } from './DeferredFeature';
import CustomFieldManager, { CustomField } from './CustomFieldManager';
import SavedSetups from './SavedSetups';
import SetupComparison from './SetupComparison';
import ShareSetupModal from './ShareSetupModal';
import ViewSharedSetupModal from './ViewSharedSetupModal';
import SaveSetupModal from './SaveSetupModal';
import CreateBaseSetupView from './CreateBaseSetupView';
import BaseTemplatePicker from './BaseTemplatePicker';
import TodoList from './TodoList';
import TimingDataDisplay from './TimingDataDisplay';
import ActiveOnlyLapsSessionLinkSlot from './ActiveOnlyLapsSessionLinkSlot';
import TrackTraceEntry from '@/features/track-trace/TrackTraceEntry';
import { useTrackTraceEnabled } from '@/features/track-trace/api';
import { attachTimingDataToSession, type TimingData } from '@/lib/timingData';
import { buildPerformanceSummary, parsePerformancePosition } from '@/lib/performanceSummary';
import {
  buildScheduleFinishSyncDecision,
  isBlankScheduleFinishingPosition,
} from '@/lib/scheduleFinishingPosition';
import HomeLanding, { HomeAction } from './HomeLanding';
import PartsReference from './PartsReference';
import RaceSchedule from './RaceSchedule';
import { readSchedulePages, type SeasonalRaceEntry } from '@/lib/raceSeasons';

const HandlingFeedback = deferredFeature(() => import('./HandlingFeedback'), 'Setup Assist').Component;
const ScanTimingScreen = deferredFeature(() => import('./ScanTimingScreen'), 'timing scanner').Component;
const TrackTraceSessionLink = deferredFeature(() => import('@/features/track-trace/TrackTraceSessionLink'), 'OnlyFast Track Trace telemetry linking').Component;
import {
  getRaceRolloverSelection,
  getRaceFinalScheduledDate,
  getRaceScheduleNavigation,
  getScheduleRaceKey,
  getUpcomingScheduleEntries,
  sortScheduleEntriesByDate,
  toLocalDateOnly,
  type ScheduleRaceEntry,
} from '@/lib/scheduleSelection';
import { SAFE_BACK_DASHBOARD_EVENT, consumePendingSafeBackDashboardView } from '@/lib/safeBack';
import { isOnlyFastFilePickerOpen } from '@/lib/filePickerState';
import { useBetaFeatures } from '@/hooks/useBetaFeatures';
import { BETA_FEATURES } from '@/lib/betaFeatures';
import { failedRead, startupRead, watchStartupResume } from '@/lib/startupRecovery';

import {
  enqueue as enqueuePending,
  readQueue as readPendingQueue,
  drainOwnedQueue,
  confirmPendingSave,
  setupSyncError,
  removeFromQueue as removePending,
  isNetworkError,
} from '@/lib/offlineQueue';
import { getAccountStatus } from '@/lib/subscription';
import {
  getEffectiveTier,
  readMembership,
  checkSavePermission,
  isRaceWeekendEditLocked,
  getSetupPermissions,
} from '@/lib/membership';
import RookieHouseAdPage from './RookieHouseAdPage';
import { nativeAds } from '@/lib/nativeAds';
import {
  createNewRaceWeekendSessions,
  getDefaultRaceSessionLabels,
  DEFAULT_RACE_SESSION_ORDER,
  DEFAULT_RACE_SESSION_TYPES,
  isDefaultRaceSessionType,
  isGeneratedSessionPlaceholder,
  isValidSavedRaceSession,
  RACE_SESSION_TYPES,
  resolveSavedRaceWeekendSessions,
  type RaceSessionType,
  type RaceWeekendSessionRow,
} from '@/lib/raceWeekendSessions';
import {
  buildRaceSetupChoices,
  normalizeRaceDate,
  normalizeRaceTrack,
  raceTrackSearchToken,
  resolveRaceSetupForEvent,
  type RaceSetupChoice,
  type RaceSetupResolutionSource,
} from '@/lib/raceSetupResolution';



interface SetupDashboardProps {
  user: User | null;
  selectedCar: string;
  onSignInClick: () => void;
  onChangeClass: () => void;
  classLocksEnabled: boolean;
  onUpgrade: (event?: React.MouseEvent) => void;
  landingRequest?: number;
}

const readCarNumber = (user: User | null | undefined, override?: string): string => {
  if (!user) return '';
  if (override !== undefined) return override;
  try {
    const local = localStorage.getItem(`car_number_override_${user.id}`);
    if (local !== null) return local;
  } catch {/* ignore */}
  const meta: any = user.user_metadata || {};
  return meta.car_number || '';
};

// A race day supports up to 6 sessions. The first 3 are the canonical defaults
// (Hot Laps / Heat / Main); the remaining 3 are optional user-added "extra"
// slots. setup_type stores this stable slot key (NOT the display label) so
// save/load/update/swipe never depend on the editable session name.
type SetupType = RaceSessionType;

// Default display names + canonical session_order for the built-in slots.
const DEFAULT_TAB_LABELS: Record<SetupType, { full: string; short: string }> = {
  base: { full: 'Hot Laps Setup', short: 'Hot Laps' },
  heat: { full: 'Heat Setup', short: 'Heat' },
  main: { full: 'Main Event Setup', short: 'Main Event' },
  extra1: { full: '', short: '' },
  extra2: { full: '', short: '' },
  extra3: { full: '', short: '' },
};

// Every slot key, in canonical fallback order. session_order (when present)
// drives the real ordering; this is only the tie-break / default order.
const ALL_SLOTS: SetupType[] = [...RACE_SESSION_TYPES];
const DEFAULT_SESSION_SLOTS: SetupType[] = [...DEFAULT_RACE_SESSION_TYPES];
const MAX_SESSIONS = 6;

// Default session_order for the built-in slots (Hot Laps=1, Heat=2, Main=3).
const DEFAULT_ORDER: Record<SetupType, number> = {
  ...DEFAULT_RACE_SESSION_ORDER,
};

interface SetupState {
  [key: string]: string;
}


const emptySetup = (): SetupState => ({
  trackName: '',
  raceDate: new Date().toISOString().split('T')[0],
  raceClass: '',
  trackCondition: '',
  latitude: '',
  longitude: '',
  temperature: '',
  humidity: '',
  windSpeed: '',
  windDirection: '',
  cross_weight: '',
  toe: '',
  toe_direction: '',
  front_ride_height: '',
  rear_ride_height: '',
  stagger: '',
  rf_caster: '', rf_camber: '', rf_pressure: '', rf_shock: '', rf_spring: '', rf_wheel_offset: '', rf_cw_turns: '',
  lf_caster: '', lf_camber: '', lf_pressure: '', lf_shock: '', lf_spring: '', lf_wheel_offset: '', lf_cw_turns: '',
  lr_tire_size: '', lr_pressure: '', lr_shock: '', lr_spring: '', lr_wheel_offset: '', lr_cw_turns: '',
  rr_tire_size: '', rr_pressure: '', rr_shock: '', rr_spring: '', rr_wheel_offset: '', rr_cw_turns: '',
  lr_trailing_arm: '', rr_trailing_arm: '',
  third_link: '', panhard_bar: '', gear_ratio: '',
  notes: '',
  entry_handling: '',
  mid_handling: '',
  exit_handling: '',
  session_fastest_lap: '',
  session_slowest_lap: '',
  session_started: '',
  session_finished: '',
  top_wing_angle: '', top_wing_offset: '', nose_wing_angle: '',
  side_boards: '', nerf_bar_height: '',
  front_sprocket: '', rear_sprocket: '', chain_tension: '',
  front_axle: '', fuel_mixture: '', bumper_height: '',
  total_weight: '', left_side_pct: '', rear_weight_pct: '',
  lead_location: '', lead_weight: '',
  trackShape: '', trackLength: '',
  setup_name: '',

});

// A fresh, fully-keyed setups map (all 6 slots). Extra slots start blank and
// are only surfaced once the user adds them (they have a label / id / data).
const emptyAllSetups = (): Record<SetupType, SetupState> => ({
  base: emptySetup(),
  heat: emptySetup(),
  main: emptySetup(),
  extra1: emptySetup(),
  extra2: emptySetup(),
  extra3: emptySetup(),
});


const TAB_ORDER: SetupType[] = ['base', 'heat', 'main'];
const AUTOSAVE_MS = 5 * 60 * 1000; // 5 minutes
const IDLE_HOME_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const STATE_STORAGE_KEY = 'onlyfast_setup_state_v2';
const LAST_ROUTE_STORAGE_KEY = 'onlyfast_last_route_v1';
const LAST_OPENED_SETUP_PREFIX = 'onlyfast_last_opened_setup_';

type DashboardView = 'home' | 'setup' | 'saved' | 'compare' | 'create-base' | 'todo' | 'parts' | 'schedule';

interface SavedDashboardRoute {
  view: DashboardView;
  activeTab?: SetupType;
  setupId?: string;
  timestamp: number;
}

const VALID_DASHBOARD_VIEWS: DashboardView[] = ['home', 'setup', 'saved', 'compare', 'create-base', 'todo', 'parts', 'schedule'];

const isDashboardView = (value: unknown): value is DashboardView =>
  typeof value === 'string' && VALID_DASHBOARD_VIEWS.includes(value as DashboardView);

const readSavedDashboardRoute = (): SavedDashboardRoute | null => {
  try {
    const raw = localStorage.getItem(LAST_ROUTE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !isDashboardView(parsed.view) || typeof parsed.timestamp !== 'number') return null;
    const activeTab = ALL_SLOTS.includes(parsed.activeTab as SetupType) ? (parsed.activeTab as SetupType) : undefined;
    return {
      view: parsed.view,
      activeTab,
      setupId: typeof parsed.setupId === 'string' ? parsed.setupId : undefined,
      timestamp: parsed.timestamp,
    };
  } catch {
    return null;
  }
};

const writeSavedDashboardRoute = (route: SavedDashboardRoute): void => {
  try {
    localStorage.setItem(LAST_ROUTE_STORAGE_KEY, JSON.stringify(route));
  } catch {}
};

// Single unified meta for the whole setup file (one name, separate DB ids per tab)
interface UnifiedSavedMeta {
  name?: string;
  ids: Partial<Record<SetupType, string>>;
  raceScheduleId?: string;
  raceWeekendId?: string;
  createdAt?: string;
}

interface QueriedWeekendSessions {
  raceKey: string;
  choice: RaceSetupChoice | null;
  rows: RaceWeekendSessionRow[];
  choices: RaceSetupChoice[];
  source: RaceSetupResolutionSource;
  canLinkToSchedule: boolean;
  queryFailed?: boolean;
}

interface RaceSetupPickerState {
  race: ScheduleRaceEntry;
  label: string;
  choices: RaceSetupChoice[];
  linkChoiceToRace: boolean;
  error?: string;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const cleanJsonValue = (value: unknown): unknown => {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return null;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(cleanJsonValue);
  if (value instanceof Date) return value.toISOString();
  if (!isPlainObject(value)) return null;

  return Object.entries(value).reduce<Record<string, unknown>>((acc, [key, entry]) => {
    acc[key] = cleanJsonValue(entry);
    return acc;
  }, {});
};

const cleanPayload = (payload: Record<string, unknown>) =>
  Object.entries(payload).reduce<Record<string, unknown>>((acc, [key, value]) => {
    if (value === undefined) return acc;
    acc[key] = key === 'custom_fields' || key === 'timing_data' ? cleanJsonValue(value) : value;
    return acc;
  }, {});

function withoutMissingEmptyColumn(payload: Record<string, unknown>, error: { code: string; message: string }) {
  const column = error.code === 'PGRST204'
    ? error.message.match(/^Could not find the '(\w+)' column of 'race_setups' in the schema cache/i)?.[1]
    : error.code === '42703'
      ? error.message.match(/^column "?(\w+)"? of relation "?race_setups"? does not exist/i)?.[1]
      : undefined;
  // Only omit empty values. A field with saved data must survive schema errors.
  if (!column || payload[column] !== null) return null;
  const next = { ...payload };
  delete next[column];
  return next;
}

function sameSetupValue(saved: unknown, queued: unknown): boolean {
  if (saved === queued) return true;
  if (Array.isArray(saved) && Array.isArray(queued)) {
    return saved.length === queued.length && queued.every((value, i) => sameSetupValue(saved[i], value));
  }
  if (!isPlainObject(saved) || !isPlainObject(queued)) return false;
  const expected = Object.entries(queued);
  return Object.keys(saved).length === expected.length && expected.every(([key, value]) => sameSetupValue(saved[key], value));
}

function matchesSetupPayload(row: Record<string, unknown>, payload: Record<string, unknown>): boolean {
  return Object.entries(payload).every(([key, value]) => sameSetupValue(row[key], value));
}

const lastOpenedSetupKey = (userId: string) => `${LAST_OPENED_SETUP_PREFIX}${userId}`;

const normalizedText = (value: unknown) => String(value ?? '').trim();
const RACE_SETUP_RESOLUTION_COLUMNS = [
  'id',
  'race_schedule_id',
  'setup_name',
  'setup_type',
  'session_label',
  'session_order',
  'track_name',
  'race_date',
  'timing_data',
  'created_at',
  'updated_at',
].join(',');

const isBaseTemplateSetup = (setup: any): boolean =>
  normalizedText(setup?.setup_type) === 'base_template' ||
  normalizedText(setup?.setup_name).toUpperCase().startsWith('[BASE TEMPLATE]');

const formatOrdinalPosition = (position: number): string => {
  const mod100 = position % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${position}th`;
  if (position % 10 === 1) return `${position}st`;
  if (position % 10 === 2) return `${position}nd`;
  if (position % 10 === 3) return `${position}rd`;
  return `${position}th`;
};

const SetupDashboard: React.FC<SetupDashboardProps> = ({
  user,
  selectedCar,
  onSignInClick,
  onChangeClass,
  classLocksEnabled,
  onUpgrade,
  landingRequest = 0,
}) => {
  const membershipRevision = useMembershipRevision();
  const trackTraceEnabled = useTrackTraceEnabled(user?.id ?? null);
  const defaults = getDefaultRaceSessionLabels(selectedCar);
  const TAB_LABELS = {
    ...DEFAULT_TAB_LABELS,
    base: { full: `${defaults.base} Setup`, short: defaults.base },
    heat: { full: `${defaults.heat} Setup`, short: defaults.heat },
    main: { full: `${defaults.main} Setup`, short: defaults.main },
  };
  const { template: customCarTemplate, initialSheet } = useCustomCarTemplate();
  const { hasBetaFeature, testerKind } = useBetaFeatures();
  const onlyLapsLinkingEnabled =
    // OnlyLaps integration is a later phase of this isolated OnlyFast project.
    supabaseUrl !== 'https://mfzajhnfonrfuiwxgvhe.supabase.co' &&
    testerKind === 'experimental' &&
    hasBetaFeature(BETA_FEATURES.testAccountFullAccess);
  useEffect(() => {
    setAnalyticsRacingContext(selectedCar, EXPANDED_CLASS_CONFIGS[selectedCar]?.category || 'dirt_oval');
  }, [selectedCar]);
  const [activeTab, setActiveTab] = useState<SetupType>('base');
  // Always keep ALL 6 slot keys present so reads like setups[activeTab] are never
  // undefined (extra slots stay blank until the user adds them).
  const [setups, setSetups] = useState<Record<SetupType, SetupState>>(emptyAllSetups);

  // Unified: one file name covers all three tabs, with DB ids stored per tab
  const [savedMeta, setSavedMeta] = useState<UnifiedSavedMeta>({ name: undefined, ids: {} });
  // Timing data is keyed by the durable race_setups row id, never by a display
  // tab or label. The selected session is fetched separately by that id.
  const [timingDataBySessionId, setTimingDataBySessionId] = useState<Record<string, TimingData | null>>({});
  const [customFields, setCustomFields] = useState<CustomField[]>([]);

  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [saveMessage, setSaveMessage] = useState('');
  const [carNumberOverride, setCarNumberOverride] = useState<string | undefined>(undefined);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [baseTemplateRefresh, setBaseTemplateRefresh] = useState(0);
  // A menu selection from Track Trace must win over automatic session resume.
  const location = useLocation();
  const navigate = useNavigate();
  const requested = location.state?.dashboardAction;
  const [activeView, setActiveView] = useState<DashboardView>(() => isDashboardView(requested) ? requested : 'home');
  useEffect(() => {
    if (!isDashboardView(requested) && requested !== 'view-shared') return;
    const {dashboardAction: _action, ...remaining} = location.state;
    navigate(location.pathname + location.search + location.hash, {replace:true, state:remaining});
  }, [location, navigate, requested]);

  const [savedSetupsList, setSavedSetupsList] = useState<any[]>([]);
  const [scheduleRows, setScheduleRows] = useState<SeasonalRaceEntry[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(Boolean(user));
  const [scheduleToday, setScheduleToday] = useState(() => new Date());
  const [displayedRaceKey, setDisplayedRaceKey] = useState('');
  const [queriedWeekendSessions, setQueriedWeekendSessions] = useState<QueriedWeekendSessions | null>(null);
  const [raceSetupPicker, setRaceSetupPicker] = useState<RaceSetupPickerState | null>(null);
  const [racePickerBusy, setRacePickerBusy] = useState(false);
  const [raceSlideDirection, setRaceSlideDirection] = useState<'left' | 'right' | null>(null);
  const [raceIsAnimating, setRaceIsAnimating] = useState(false);
  const [baseTemplateToEdit, setBaseTemplateToEdit] = useState<any | null>(null);
  const [showCopyFromPast, setShowCopyFromPast] = useState(false);
  const [shareModalSetup, setShareModalSetup] = useState<any>(null);
  // "View Shared Setup" modal (enter a share code to view a read-only setup).
  const [viewSharedOpen, setViewSharedOpen] = useState(requested === 'view-shared');
  const [lastAutoSave, setLastAutoSave] = useState<Date | null>(null);
  const [stateLoaded, setStateLoaded] = useState(false);
  const [baseTemplateMessage, setBaseTemplateMessage] = useState('');
  const [resumedBanner, setResumedBanner] = useState<string | null>(null);
  const [resumeAttempted, setResumeAttempted] = useState(landingRequest > 0 || isDashboardView(requested) || requested === 'view-shared');
  useEffect(() => {
    if (!landingRequest) return;
    // A successful initial selection/class change is a home navigation action.
    // Later explicit New/Edit/Base Setup actions retain their existing routes.
    setActiveView('home');
    setResumeAttempted(true);
  }, [landingRequest]);
  const stateStorageKey = STATE_STORAGE_KEY + ':' + (user?.id || 'guest');
  const [pendingCount, setPendingCount] = useState<number>(() => {
    try { return readPendingQueue(user?.id).length; } catch { return 0; }
  });
  const [drainingOwner, setDrainingOwner] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<{ ownerId: string; message: string } | null>(null);
  const draining = !!user && drainingOwner === user.id;

  // Save modal state
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  // "New Setup" flow state
  const [newSetupPromptOpen, setNewSetupPromptOpen] = useState(false);
  const [saveThenClear, setSaveThenClear] = useState(false);

  // Per-session custom display labels (display only — does NOT change setup_type,
  // so the swipe system continues to work on the stable slot keys unchanged).
  const [sessionLabels, setSessionLabels] = useState<Partial<Record<SetupType, string>>>({});
  // Per-session stable ordering. Drives the horizontal selector + swipe order.
  // session_label is display-only; session_order is the ordering identifier.
  const [sessionOrders, setSessionOrders] = useState<Partial<Record<SetupType, number>>>({});
  const [deletedSessionSlots, setDeletedSessionSlots] = useState<Partial<Record<SetupType, boolean>>>({});
  const [addedSessionSlots, setAddedSessionSlots] = useState<Partial<Record<SetupType, boolean>>>({});


  // Active-session edit controls (pencil menu / rename / delete / add).
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [addSessionOpen, setAddSessionOpen] = useState(false);
  const [addSessionValue, setAddSessionValue] = useState('');
  const [addSessionError, setAddSessionError] = useState<string | null>(null);

  const [classLockNoticeOpen, setClassLockNoticeOpen] = useState(false);
  const saveAdContext = useRef({ userId: user?.id, activeView, saveModalOpen });
  const pendingSaveAd = useRef<{
    ticket: ReturnType<typeof nativeAds.beginManualSave>;
    userId: string | undefined;
    outcome: { persisted: boolean; queued: boolean; editing: boolean };
  } | null>(null);
  useLayoutEffect(() => {
    saveAdContext.current = { userId: user?.id, activeView, saveModalOpen };
  }, [user?.id, activeView, saveModalOpen]);
  useLayoutEffect(() => nativeAds.setPlacement(user?.id ?? null, activeView), [user?.id, activeView]);
  useLayoutEffect(() => {
    if (saveModalOpen || !pendingSaveAd.current) return;
    const pending = pendingSaveAd.current;
    pendingSaveAd.current = null;
    // The save dialog is now absent from the committed UI. Consume this pause
    // immediately; never queue a retry after navigation, editing or cooldown.
    const context = saveAdContext.current;
    nativeAds.completeManualSave(pending.ticket, {
      ...pending.outcome,
      editing: pending.outcome.editing || context.activeView !== 'setup' || context.userId !== pending.userId,
    });
  }, [saveModalOpen]);


  // Swipe animation state
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const orderedSessionsRef = useRef<SetupType[]>(DEFAULT_SESSION_SLOTS);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef(Date.now());
  const previousSelectedCarRef = useRef(selectedCar);
  const previousAutomaticRaceKeyRef = useRef('');

  const prefix = useId();
  const currentSetup = setups[activeTab];
  const trackCategory = EXPANDED_CLASS_CONFIGS[currentSetup.raceClass || selectedCar]?.category;
  const carNumber = readCarNumber(user, carNumberOverride);
  const effectiveTier = getEffectiveTier(readMembership(user?.user_metadata || {}));
  const setupPolicies2027 = useSetupPolicies2027(user?.id ?? null);
  const accountAccess2027 = useTestingAccountAccess(user?.id);
  const accessSetupId = activeView === 'setup' ? savedMeta.ids[activeTab] : undefined;
  const accessUserId = user?.id;
  const [verifiedSetupAccess, setVerifiedSetupAccess] = useState<{
    id: string;
    userId: string;
    membershipRevision: number;
    editable: boolean;
    readable: boolean;
    reason?: string;
  } | null>(null);
  const serverSetupAccess = verifiedSetupAccess?.id === accessSetupId &&
    verifiedSetupAccess?.userId === accessUserId &&
    verifiedSetupAccess?.membershipRevision === membershipRevision ? verifiedSetupAccess : null;
  useEffect(() => {
    if (!setupPolicies2027 || !accessSetupId || !accessUserId) {
      setVerifiedSetupAccess(null);
      return;
    }
    let active = true;
    let latestRequest = 0;
    const load = async () => {
      const request = ++latestRequest;
      const result = await supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: accessSetupId });
      if (!active || request !== latestRequest) return;
      setVerifiedSetupAccess({
        id: accessSetupId,
        userId: accessUserId,
        membershipRevision,
        editable: !result.error && result.data?.editable === true,
        readable: !result.error && result.data?.readable === true,
        reason: result.data?.reason || (result.error ? 'verification_unavailable' : undefined),
      });
    };
    void load();
    const interval = setInterval(() => void load(), 30000);
    return () => { active = false; clearInterval(interval); };
    // The ID can be assigned before an insert finishes. Recheck after saves
    // and after the offline write queue drains, even when that ID is unchanged.
  }, [setupPolicies2027, accessSetupId, accessUserId, membershipRevision, refreshTrigger]);
  const [lockClock, setLockClock] = useState(Date.now());
  useEffect(() => { if (effectiveTier !== 'sportsman') return; const timer = setInterval(() => setLockClock(Date.now()), 30000); return () => clearInterval(timer); }, [effectiveTier]);
  const sportsmanReadOnly = effectiveTier === 'unsubscribed' ||
    (setupPolicies2027 && !!user && testingClassReadOnly(accountAccess2027, currentSetup.raceClass || selectedCar)) ||
    (setupPolicies2027 && !!accessSetupId && (serverSetupAccess?.id !== accessSetupId || !serverSetupAccess.editable)) ||
    (effectiveTier === 'sportsman' && !!savedMeta.name &&
    (!savedMeta.createdAt || !Number.isFinite(Date.parse(savedMeta.createdAt)) || getSetupPermissions(effectiveTier, savedMeta.createdAt, false, lockClock).locked));
  const currentClassSaveRestricted = classLocksEnabled &&
    (currentSetup.raceClass || selectedCar).trim().toLowerCase() !== selectedCar.trim().toLowerCase();

  const prefersReducedMotion = (() => {
    try {
      return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  })();

  const buildCurrentRoute = useCallback((): SavedDashboardRoute => {
    if (activeView === 'setup') {
      if (deletedSessionSlots[activeTab]) {
        return { view: 'home', timestamp: Date.now() };
      }
      return {
        view: 'setup',
        activeTab,
        setupId: savedMeta.ids[activeTab],
        timestamp: Date.now(),
      };
    }

    return { view: activeView, timestamp: Date.now() };
  }, [activeView, activeTab, deletedSessionSlots, savedMeta.ids]);

  const saveCurrentRoute = useCallback(() => {
    if (!stateLoaded || !resumeAttempted) return;
    if (isOnlyFastFilePickerOpen()) {
      return;
    }
    writeSavedDashboardRoute(buildCurrentRoute());
  }, [buildCurrentRoute, resumeAttempted, stateLoaded]);

  useEffect(() => {
    if (!stateLoaded || selectedCar !== CUSTOM_CAR || !customCarTemplate) return;
    setSetups(prev => {
      let changed = false;
      const next = { ...prev };
      ALL_SLOTS.forEach(slot => {
        if (!prev[slot][CUSTOM_SHEET_KEY] && (!prev[slot].raceClass || prev[slot].raceClass === CUSTOM_CAR)) {
          next[slot] = { ...prev[slot], [CUSTOM_SHEET_KEY]: JSON.stringify(snapshotCustomSheet(customCarTemplate)) };
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [stateLoaded, selectedCar, customCarTemplate, setups]);

  const initialSheetApplied = useRef(false);
  useEffect(() => {
    if (!stateLoaded || !initialSheet || initialSheetApplied.current) return;
    initialSheetApplied.current = true;
    setSetups(prev => ({ ...prev, base: { ...prev.base, [CUSTOM_SHEET_KEY]: JSON.stringify(snapshotCustomSheet(initialSheet)) } }));
  }, [stateLoaded, initialSheet]);

  // Capture mount-time sheet compatibility. Account changes remount this workspace.
  const initialDraftScope = useRef({ stateStorageKey, selectedCar, classLocksEnabled });
  // Load persisted state on mount
  useEffect(() => {
    const { stateStorageKey, selectedCar, classLocksEnabled } = initialDraftScope.current;
    try {
      const raw = localStorage.getItem(stateStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const draftClass = parsed.setups?.base?.raceClass;
        if (classLocksEnabled && draftClass && draftClass.trim().toLowerCase() !== selectedCar.trim().toLowerCase()) throw new Error('Inactive vehicle');
        if (!canAccessSetupClass(draftClass) || !areSetupSheetsCompatible(draftClass, selectedCar)) throw new Error('Different sheet type');
        if ((selectedCar === CUSTOM_CAR || draftClass === CUSTOM_CAR) && draftClass !== selectedCar) throw new Error('Different sheet type');
        if (parsed.setups) {
          // Merge persisted setups onto a fully-keyed (6-slot) base so extra
          // sessions survive a reload and no slot is ever undefined.
          const merged = emptyAllSetups();
          (Object.keys(merged) as SetupType[]).forEach(t => {
            if (parsed.setups[t]) merged[t] = { ...emptySetup(), ...parsed.setups[t] };
          });
          setSetups(merged);
        }
        // Restore per-session display labels and ordering for extra sessions.
        if (parsed.sessionLabels) setSessionLabels(parsed.sessionLabels);
        if (parsed.sessionOrders) setSessionOrders(parsed.sessionOrders);
        if (parsed.deletedSessionSlots) setDeletedSessionSlots(parsed.deletedSessionSlots);
        if (parsed.addedSessionSlots) setAddedSessionSlots(parsed.addedSessionSlots);
        if (parsed.savedMeta) {
          // Migrate older shape {base:{id,name},heat:{id,name},main:{id,name}} → unified
          if (parsed.savedMeta.ids !== undefined) {
            setSavedMeta(parsed.savedMeta);
          } else if (parsed.savedMeta.base || parsed.savedMeta.heat || parsed.savedMeta.main) {
            const name = parsed.savedMeta.base?.name || parsed.savedMeta.heat?.name || parsed.savedMeta.main?.name;
            setSavedMeta({
              name,
              ids: {
                base: parsed.savedMeta.base?.id,
                heat: parsed.savedMeta.heat?.id,
                main: parsed.savedMeta.main?.id,
              },
            });
          }
        }

      }
    } catch {}
    setStateLoaded(true);
  }, []);

  // Persist state on any change (only after initial load)
  useEffect(() => {
    if (!stateLoaded) return;
    try {
      localStorage.setItem(stateStorageKey, JSON.stringify({
        setups, savedMeta, customFields, activeTab,
        // Persist extra-session metadata so they survive reloads.
        sessionLabels, sessionOrders, deletedSessionSlots, addedSessionSlots,
        timestamp: Date.now(),
      }));
    } catch {}
  }, [setups, savedMeta, customFields, activeTab, sessionLabels, sessionOrders, deletedSessionSlots, addedSessionSlots, stateLoaded, stateStorageKey]);

  useEffect(() => {
    if (!stateLoaded) return;
    const classChanged = previousSelectedCarRef.current &&
      previousSelectedCarRef.current.trim().toLowerCase() !== selectedCar.trim().toLowerCase();
    previousSelectedCarRef.current = selectedCar;

    if (classChanged) {
      const cleared = emptyAllSetups();
      (Object.keys(cleared) as SetupType[]).forEach(t => {
        cleared[t] = { ...cleared[t], raceClass: selectedCar };
      });
      setSetups(cleared);
      setSavedMeta({ name: '', ids: {} });
      setActiveTab('base');
      return;
    }
    // Fill empty slots without relabeling any historical session or setup.
    setSetups(prev => {
      const next = { ...prev };
      (Object.keys(next) as SetupType[]).forEach(t => {
        next[t] = { ...next[t], raceClass: next[t].raceClass || selectedCar };
      });
      return next;
    });
  }, [selectedCar, stateLoaded, classLocksEnabled]);


  const dashboardOwner = user?.id;
  const [setupsUnavailable, setSetupsUnavailable] = useState(false);
  const [scheduleUnavailable, setScheduleUnavailable] = useState(false);
  const retrySetupRead = useRef(() => {});
  const scheduleRead = useRef<(afterMutation?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    if (!dashboardOwner) return;
    const controller = new AbortController();
    let pending = false;
    let failed = false;
    const load = () => {
      if (pending) return;
      pending = true;
      setSetupsUnavailable(false);
      void startupRead('dashboard-setups', async signal => {
        const { data, error, status } = await supabase
          .from('race_setups')
          .select('*')
          .eq('user_id', dashboardOwner)
          .order('created_at', { ascending: false })
          .limit(30)
          .retry(false)
          .abortSignal(signal);
        if (error) throw failedRead(error, status);
        return data;
      }, controller.signal).then(data => {
        failed = false;
        if (!controller.signal.aborted && data) setSavedSetupsList(data);
      }).catch(() => {
        if (!controller.signal.aborted) {
          failed = true;
          setSetupsUnavailable(true);
        }
      }).finally(() => { pending = false; });
    };
    load();
    retrySetupRead.current = load;
    const stopResume = watchStartupResume(() => { if (failed) load(); });
    return () => {
      controller.abort();
      stopResume();
      retrySetupRead.current = () => {};
    };
  }, [dashboardOwner, refreshTrigger, selectedCar]);

  useEffect(() => {
    setCarNumberOverride(readCarNumber(user));
  }, [user]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && user && detail.userId === user.id) {
        setCarNumberOverride(detail.carNumber || '');
      }
    };
    window.addEventListener('car-number-updated', handler);
    return () => window.removeEventListener('car-number-updated', handler);
  }, [user]);

  const loadScheduleRows = useCallback((archivedSeasonId?: string) => {
    if (archivedSeasonId) {
      const archivedAt = new Date().toISOString();
      setScheduleRows(rows => rows.map(row => row.season_id === archivedSeasonId
        ? { ...row, race_seasons: { archived_at: archivedAt } }
        : row));
    }
    return scheduleRead.current(true);
  }, []);
  useEffect(() => {
    if (!dashboardOwner) {
      setScheduleRows([]);
      setScheduleLoading(false);
      return;
    }

    const controller = new AbortController();
    let pending: Promise<void> | undefined;
    let refreshQueued = false;
    const read = (signal: AbortSignal) => readSchedulePages<SeasonalRaceEntry>(async (from, to) => {
      const currentSchema = await supabase
        .from('race_schedule')
        .select('id,season_id,race_date,race_end_date,track,organization,finishing_position,race_seasons(archived_at)')
        .eq('user_id', dashboardOwner)
        .order('race_date', { ascending: true })
        .order('id').range(from, to)
        .retry(false)
        .abortSignal(signal)
        .returns<SeasonalRaceEntry[]>();

      if (!currentSchema.error) return currentSchema.data || [];

      // Keep existing accounts usable while the optional multi-day column is
      // rolling out. PostgREST returns schema errors instead of throwing them.
      const errorText = `${currentSchema.error.code || ''} ${currentSchema.error.message || ''}`;
      if (!/race_end_date/i.test(errorText)) throw failedRead(currentSchema.error, currentSchema.status);

      const legacySchema = await supabase
        .from('race_schedule')
        .select('id,season_id,race_date,track,organization,finishing_position,race_seasons(archived_at)')
        .eq('user_id', dashboardOwner)
        .order('race_date', { ascending: true })
        .order('id').range(from, to)
        .retry(false)
        .abortSignal(signal)
        .returns<SeasonalRaceEntry[]>();
      if (legacySchema.error) throw failedRead(legacySchema.error, legacySchema.status);
      return (legacySchema.data || []).map(row => ({ ...row, race_end_date: null }));
    });
    const load = (afterMutation = false) => {
      if (pending) {
        refreshQueued ||= afterMutation;
        return pending;
      }
      setScheduleUnavailable(false);
      pending = startupRead('dashboard-schedule', read, controller.signal).then(rows => {
        if (!controller.signal.aborted && !refreshQueued) setScheduleRows(rows);
      }).catch(() => {
        if (!controller.signal.aborted) {
          setScheduleUnavailable(true);
        }
      }).finally(() => {
        pending = undefined;
        if (!controller.signal.aborted) setScheduleLoading(false);
        if (refreshQueued && !controller.signal.aborted) {
          refreshQueued = false;
          return load();
        }
      });
      return pending;
    };
    scheduleRead.current = load;
    void load();
    const stopResume = watchStartupResume(() => { void load(); });
    return () => {
      controller.abort();
      stopResume();
    };
  }, [dashboardOwner]);

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleMidnightRefresh = () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 1, 0);
      midnightTimer = setTimeout(() => {
        setScheduleToday(new Date());
        scheduleMidnightRefresh();
      }, Math.max(1000, nextMidnight.getTime() - now.getTime()));
    };
    const refreshLocalDate = () => setScheduleToday(new Date());
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshLocalDate();
    };

    scheduleMidnightRefresh();
    window.addEventListener('focus', refreshLocalDate);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      window.removeEventListener('focus', refreshLocalDate);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  const selectedSessionId = savedMeta.ids[activeTab];

  useEffect(() => {
    if (!user || !selectedSessionId) return;
    let cancelled = false;

    setTimingDataBySessionId(prev => ({ ...prev, [selectedSessionId]: null }));
    (async () => {
      try {
        const { data, error } = await supabase
          .from('race_setups')
          .select('id,timing_data')
          .eq('user_id', user.id)
          .eq('id', selectedSessionId)
          .maybeSingle();
        if (error) throw error;
        if (!cancelled) {
          setTimingDataBySessionId(prev => ({
            ...prev,
            [selectedSessionId]: attachTimingDataToSession(data?.timing_data, selectedSessionId),
          }));
        }
      } catch {
        if (!cancelled) {
          setTimingDataBySessionId(prev => ({ ...prev, [selectedSessionId]: null }));
        }
      }
    })();

    return () => { cancelled = true; };
  }, [user, selectedSessionId]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || !detail.action) return;
      const a = detail.action;
      // 'view-shared' opens the read-only View Shared Setup modal — it is not a view.
      if (a === 'view-shared') {
        setViewSharedOpen(true);
        return;
      }
      if (a === 'home' || a === 'setup' || a === 'saved' || a === 'compare' || a === 'create-base' || a === 'todo' || a === 'parts' || a === 'schedule') {
        if (a === 'create-base') setBaseTemplateToEdit(null);
        setActiveView(a);
      }
    };
    window.addEventListener('onlyfast-menu', handler);
    return () => window.removeEventListener('onlyfast-menu', handler);
  }, []);

  useEffect(() => {
    const applySafeBackView = (view: unknown) => {
      if (isDashboardView(view)) {
        setActiveView(view);
      }
    };

    applySafeBackView(consumePendingSafeBackDashboardView());

    const handler = (e: Event) => {
      applySafeBackView((e as CustomEvent).detail?.view);
    };

    window.addEventListener(SAFE_BACK_DASHBOARD_EVENT, handler);
    return () => window.removeEventListener(SAFE_BACK_DASHBOARD_EVENT, handler);
  }, []);

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    const blockForFilePicker = () => {
      if (!isOnlyFastFilePickerOpen()) return false;
      return true;
    };

    const sendHome = () => {
      if (blockForFilePicker()) return;
      setActiveView('home');
    };

    const scheduleIdleTimer = () => {
      clearIdleTimer();
      idleTimerRef.current = setTimeout(sendHome, IDLE_HOME_TIMEOUT_MS);
    };

    const markActivity = () => {
      if (blockForFilePicker()) return;
      lastActivityRef.current = Date.now();
      scheduleIdleTimer();
    };

    const handleResume = () => {
      if (blockForFilePicker()) {
        lastActivityRef.current = Date.now();
        scheduleIdleTimer();
        return;
      }
      const now = Date.now();
      if (now - lastActivityRef.current >= IDLE_HOME_TIMEOUT_MS) {
        sendHome();
      }
      lastActivityRef.current = now;
      scheduleIdleTimer();
    };

    const handleVisibilityChange = () => {
      if (blockForFilePicker()) {
        if (document.visibilityState === 'visible') scheduleIdleTimer();
        return;
      }
      if (document.visibilityState === 'visible') {
        handleResume();
      } else {
        lastActivityRef.current = Date.now();
      }
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach(eventName => window.addEventListener(eventName, markActivity, { passive: true }));
    window.addEventListener('focus', handleResume);
    window.addEventListener('blur', markActivity);
    window.addEventListener('pageshow', handleResume);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    scheduleIdleTimer();

    return () => {
      clearIdleTimer();
      events.forEach(eventName => window.removeEventListener(eventName, markActivity));
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('blur', markActivity);
      window.removeEventListener('pageshow', handleResume);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Broadcast view changes so Header's menu highlights the right item
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('onlyfast-view-changed', { detail: { view: activeView } }));
    const screen = { home: 'Dashboard', setup: 'Setup Notebook', saved: 'Setup Notebook', schedule: 'Race Schedule', parts: 'Parts Reference' }[activeView];
    if (screen) trackScreen(screen);
    if (activeView === 'schedule') trackEvent('race_schedule_opened');
  }, [activeView]);

  useEffect(() => {
    saveCurrentRoute();
  }, [saveCurrentRoute]);

  useEffect(() => {
    if (!stateLoaded || !resumeAttempted) return;

    const saveOnExit = () => {
      if (isOnlyFastFilePickerOpen()) {
        return;
      }
      saveCurrentRoute();
    };
    const saveOnVisibilityChange = () => {
      if (document.visibilityState === 'visible') return;
      if (isOnlyFastFilePickerOpen()) {
        return;
      }
      saveCurrentRoute();
    };

    document.addEventListener('visibilitychange', saveOnVisibilityChange);
    window.addEventListener('pagehide', saveOnExit);
    window.addEventListener('beforeunload', saveOnExit);

    return () => {
      document.removeEventListener('visibilitychange', saveOnVisibilityChange);
      window.removeEventListener('pagehide', saveOnExit);
      window.removeEventListener('beforeunload', saveOnExit);
    };
  }, [resumeAttempted, saveCurrentRoute, stateLoaded]);

  // Carry-forward: when switching to heat/main, if that tab is essentially empty
  // (no chassis data), pre-fill it from the previous session (base→heat, heat→main).
  useEffect(() => {
    if (!stateLoaded) return;
    if (activeTab === 'base') return;
    const sourceTab: SetupType = activeTab === 'heat' ? 'base' : 'heat';
    const target = setups[activeTab];
    const source = setups[sourceTab];
    if (!source || !tabHasData(source)) return;
    // Consider chassis-relevant fields only — ignore handling/lap/finish fields so
    // we don't re-carry data after the user already used the tab.
    const ignoreKeys = new Set([
      'trackName', 'raceDate', 'raceClass', 'trackCondition',
      'latitude', 'longitude', 'temperature', 'humidity', 'windSpeed', 'windDirection',
      'entry_handling', 'mid_handling', 'exit_handling',
      ...ROAD_TRACK_KEYS,
      'session_fastest_lap', 'session_slowest_lap',
      'session_started', 'session_finished',
      'notes', 'setup_name',
    ]);
    const targetHasChassis = Object.entries(target).some(([k, v]) => !ignoreKeys.has(k) && (k === CUSTOM_SHEET_KEY ? !!readCustomSheet(v)?.sections.some(section => section.fields.some(f => f.value.trim())) : String(v || '').trim() !== ''));
    if (targetHasChassis) return;
    setSetups(prev => ({
      ...prev,
      [activeTab]: {
        ...source,
        // Reset session-specific fields for the new session
        ...emptyRoadTrackFeedback(),
        entry_handling: '',
        mid_handling: '',
        exit_handling: '',
        notes: prev[activeTab].notes || '',
        session_fastest_lap: '',
        session_slowest_lap: '',
        session_started: '',
        session_finished: '',
        setup_name: prev[activeTab].setup_name,
      },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, stateLoaded]);


  const handleChange = useCallback((field: string, value: string) => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    setSetups(prev => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], [field]: value },
    }));
  }, [activeTab, sportsmanReadOnly, currentClassSaveRestricted]);

  const handleSharedChange = useCallback((field: string, value: string) => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    const sharedFields = ['trackName', 'raceDate', 'raceClass', 'trackCondition', 'trackShape', 'trackLength', 'latitude', 'longitude', 'temperature', 'humidity', 'windSpeed', 'windDirection'];

    if (sharedFields.includes(field)) {
      // Shared (race-day-wide) fields apply to EVERY slot, including extra
      // sessions. Spread prev so no slot is dropped.
      setSetups(prev => {
        const next = { ...prev };
        (Object.keys(next) as SetupType[]).forEach(t => {
          next[t] = { ...next[t], [field]: value };
        });
        return next;
      });
    } else {
      handleChange(field, value);
    }
  }, [handleChange, sportsmanReadOnly, currentClassSaveRestricted]);


  const switchTab = useCallback((newTab: SetupType) => {
    if (newTab === activeTab || isAnimating) return;
    const navOrder = orderedSessionsRef.current.length ? orderedSessionsRef.current : ALL_SLOTS;
    const currentIdx = navOrder.indexOf(activeTab);
    const newIdx = navOrder.indexOf(newTab);
    const direction = newIdx > currentIdx ? 'left' : 'right';

    if (prefersReducedMotion) {
      setActiveTab(newTab);
      return;
    }

    setSlideDirection(direction);
    setIsAnimating(true);
    setTimeout(() => {
      setActiveTab(newTab);
      setSlideDirection(direction === 'left' ? 'right' : 'left');
      requestAnimationFrame(() => {
        setSlideDirection(null);
        setTimeout(() => { setIsAnimating(false); }, 300);
      });
    }, 250);
  }, [activeTab, isAnimating, prefersReducedMotion]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart(e.touches[0].clientX);
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStart === null) return;
    const diff = touchStart - e.changedTouches[0].clientX;
    const threshold = 80;
    if (Math.abs(diff) > threshold) {
      const navOrder = orderedSessionsRef.current.length ? orderedSessionsRef.current : ALL_SLOTS;
      const currentIdx = navOrder.indexOf(activeTab);
      if (diff > 0 && currentIdx >= 0 && currentIdx < navOrder.length - 1) {
        switchTab(navOrder[currentIdx + 1]);
      } else if (diff < 0 && currentIdx > 0) {
        switchTab(navOrder[currentIdx - 1]);
      }
    }
    setTouchStart(null);
  };

  const buildPayload = (s: SetupState, tabKey: SetupType, name?: string) => {
    if (classLocksEnabled && s.raceClass && s.raceClass.trim().toLowerCase() !== selectedCar.trim().toLowerCase()) throw new Error('Locked — Switch back to this vehicle to access this setup.');
    if (!canAccessSetupClass(s.raceClass || selectedCar)) throw new Error('This setup class is available only to the OnlyFast test account.');
    if ((s.raceClass || selectedCar) === CUSTOM_CAR && readCustomSheet(s[CUSTOM_SHEET_KEY])?.sections.some(section => section.fields.some(f => !f.label.trim()))) {
      throw new Error('Give every Custom Car field a name before saving.');
    }
    const customFieldData: Record<string, string> = {};
    customFields.forEach(f => {
      const val = s[`custom_${f.id}`];
      if (val !== undefined && val !== null && String(val).trim() !== '') customFieldData[f.name] = val;
    });

    return {
      user_id: user!.id,
      setup_type: tabKey,
      setup_name: name || s.setup_name || null,
      session_label: sessionLabels[tabKey] || (isDefaultRaceSessionType(tabKey) ? TAB_LABELS[tabKey].short : null),
      session_order: sessionOrders[tabKey] ?? DEFAULT_ORDER[tabKey],
      race_schedule_id: savedMeta.raceScheduleId || null,
      ...(savedMeta.raceWeekendId ? { race_weekend_id: savedMeta.raceWeekendId } : {}),

      track_name: s.trackName || '',
      race_date: s.raceDate || new Date().toISOString().split('T')[0],
      race_class: s.raceClass || selectedCar,
      track_shape: s.trackShape || null,
      track_length: s.trackLength || null,

      track_condition: s.trackCondition || null,
      latitude: s.latitude ? parseFloat(s.latitude) : null,
      longitude: s.longitude ? parseFloat(s.longitude) : null,
      temperature: s.temperature ? parseFloat(s.temperature) : null,
      humidity: s.humidity ? parseFloat(s.humidity) : null,
      wind_speed: s.windSpeed ? parseFloat(s.windSpeed) : null,
      wind_direction: s.windDirection || null,
      cross_weight: s.cross_weight ? parseFloat(s.cross_weight) : null,
      toe: s.toe || null,
      toe_direction: s.toe_direction || null,
      front_ride_height: s.front_ride_height || null,
      rear_ride_height: s.rear_ride_height || null,
      stagger: s.stagger ? parseFloat(s.stagger) : null,
      rf_pressure: s.rf_pressure ? parseFloat(s.rf_pressure) : null,
      rf_shock: s.rf_shock || null,
      rf_spring: s.rf_spring || null,
      rf_caster: s.rf_caster ? parseFloat(s.rf_caster) : null,
      rf_camber: s.rf_camber ? parseFloat(s.rf_camber) : null,
      rf_wheel_offset: s.rf_wheel_offset || null,
      rf_cw_turns: s.rf_cw_turns || null,
      lf_pressure: s.lf_pressure ? parseFloat(s.lf_pressure) : null,
      lf_shock: s.lf_shock || null,
      lf_spring: s.lf_spring || null,
      lf_caster: s.lf_caster ? parseFloat(s.lf_caster) : null,
      lf_camber: s.lf_camber ? parseFloat(s.lf_camber) : null,
      lf_wheel_offset: s.lf_wheel_offset || null,
      lf_cw_turns: s.lf_cw_turns || null,
      lr_tire_size: s.lr_tire_size || null,
      lr_pressure: s.lr_pressure ? parseFloat(s.lr_pressure) : null,
      lr_shock: s.lr_shock || null,
      lr_spring: s.lr_spring || null,
      lr_wheel_offset: s.lr_wheel_offset || null,
      lr_cw_turns: s.lr_cw_turns || null,
      rr_tire_size: s.rr_tire_size || null,
      rr_pressure: s.rr_pressure ? parseFloat(s.rr_pressure) : null,
      rr_shock: s.rr_shock || null,
      rr_spring: s.rr_spring || null,
      rr_wheel_offset: s.rr_wheel_offset || null,
      rr_cw_turns: s.rr_cw_turns || null,
      lr_trailing_arm: s.lr_trailing_arm ? parseFloat(s.lr_trailing_arm) : null,
      rr_trailing_arm: s.rr_trailing_arm ? parseFloat(s.rr_trailing_arm) : null,
      third_link: s.third_link || null,
      panhard_bar: s.panhard_bar || null,
      gear_ratio: s.gear_ratio || null,
      entry_handling: s.entry_handling || null,
      mid_handling: s.mid_handling || null,
      exit_handling: s.exit_handling || null,
      custom_fields: (s.raceClass || selectedCar) === CUSTOM_CAR
        ? { [CUSTOM_SHEET_KEY]: readCustomSheet(s[CUSTOM_SHEET_KEY]) || snapshotCustomSheet(customCarTemplate || emptyCustomSheet()) }
        : isLegacyRefinedDirtClass(s.raceClass || selectedCar)
          ? buildDirtCustomFields(s.raceClass || selectedCar, s, customFieldData)
        : isDevelopmentClass(s.raceClass || selectedCar)
          ? buildLibraryCustomFields(s.raceClass || selectedCar, s, customFieldData)
          : Object.keys(customFieldData).length > 0 ? customFieldData : null,
      notes: s.notes || null,
      session_fastest_lap: s.session_fastest_lap || null,
      session_slowest_lap: s.session_slowest_lap || null,
      ...dirtColumnProjection(s.raceClass || selectedCar, s),
    };
  };

  // Retry on schema differences only where the payload contains no field value.
  const dbInsert = useCallback(async (payload: any) => {
    const ownerId = payload.user_id;
    const { data: auth, error: authError } = await supabase.auth.getSession();
    if (authError) throw authError;
    if (!ownerId || auth.session?.user.id !== ownerId) throw new Error('SETUP_SIGN_IN_REQUIRED');
    if (setupPolicies2027) {
      const access = await supabase.rpc('get_onlyfast_2027_account_access');
      if (access.error || testingClassReadOnly(access.data, payload.race_class || '')) throw new Error('This racing class is read-only.');
    }
    let p = cleanPayload(payload);
    for (;;) {
      const { data, error } = await supabase.from('race_setups').insert(p).select().single();
      if (!error) return data;
      if (payload.id && (error.code === '23505' ||
          (error.code === '42501' && error.message === 'ROOKIE_SETUP_EDIT_LOCKED'))) {
        const existing = await supabase.from('race_setups').select('*').eq('id', payload.id).eq('user_id', ownerId).maybeSingle();
        if (existing.error) throw existing.error;
        if (existing.data) {
          if (matchesSetupPayload(existing.data, p)) return existing.data;
          // A response may have been lost before the driver made a newer edit.
          // The insert trigger can report a lock before the duplicate key.
          // The guarded update still rejects mechanical changes after 48 hours.
          const { id: _id, user_id: _owner, ...changes } = p;
          const updated = await supabase.from('race_setups').update(changes)
            .eq('id', payload.id).eq('user_id', ownerId).select().single();
          if (updated.error) throw updated.error;
          return updated.data;
        }
      }
      const next = withoutMissingEmptyColumn(p, error);
      if (!next) throw error;
      p = next;
    }
  }, [setupPolicies2027]);

  const dbUpdate = useCallback(async (id: string, payload: any) => {
    const ownerId = payload.user_id || user?.id;
    const { data: auth, error: authError } = await supabase.auth.getSession();
    if (authError) throw authError;
    if (!ownerId || auth.session?.user.id !== ownerId) throw new Error('SETUP_SIGN_IN_REQUIRED');
    if (setupPolicies2027) {
      const access = await supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: id });
      if (access.error || access.data?.editable !== true) throw new Error('This saved setup is read-only.');
    }
    let p = cleanPayload(payload);
    delete p.user_id;
    delete p.id;
    for (;;) {
      const { data, error } = await supabase.from('race_setups').update(p).eq('id', id).eq('user_id', ownerId).select().single();
      if (!error) return data;
      if (error.code === '42501' && error.message === 'ROOKIE_SETUP_EDIT_LOCKED') {
        const existing = await supabase.from('race_setups').select('*').eq('id', id).eq('user_id', ownerId).maybeSingle();
        if (existing.error) throw existing.error;
        if (existing.data && matchesSetupPayload(existing.data, p)) return existing.data;
      }
      const next = withoutMissingEmptyColumn(p, error);
      if (!next) throw error;
      p = next;
    }
  }, [setupPolicies2027, user?.id]);

  // Does a given tab's setup state have enough data to be worth saving?
  // Null-safe: extra session slots may be undefined until the user adds them.
  const tabHasData = (s: SetupState | undefined | null): boolean => {
    if (!s) return false;
    return Object.entries(s).some(([k, v]) => {
      if (!v) return false;
      if (k === CUSTOM_SHEET_KEY) return readCustomSheet(v)?.sections.some(section => section.fields.some(f => f.value.trim())) || false;
      if (k === 'raceDate' || k === 'raceClass' || k === 'setup_name' || k === SETUP_LIBRARY_KEY || k === 'onlyfast_dirt_oval_v1' || k === 'onlyfast_dirt_original_custom_fields') return false;
      return String(v).trim() !== '';
    });
  };

  const sessionHasSpecificData = (s: SetupState | undefined | null): boolean => {
    if (!s) return false;
    const sharedRaceFields = new Set([
      'raceDate', 'raceClass', 'setup_name', 'trackName', 'trackCondition',
      'trackShape', 'trackLength', 'latitude', 'longitude', 'temperature',
      'humidity', 'windSpeed', 'windDirection',
    ]);

    return Object.entries(s).some(([key, value]) => {
      if (!value || sharedRaceFields.has(key) || key === SETUP_LIBRARY_KEY || key === 'onlyfast_dirt_oval_v1' || key === 'onlyfast_dirt_original_custom_fields') return false;
      if (key === CUSTOM_SHEET_KEY) return readCustomSheet(value)?.sections.some(section => section.fields.some(f => f.value.trim())) || false;
      return String(value).trim() !== '';
    });
  };

  const sessionHasPayload = (t: SetupType) =>
    Boolean(
      sessionHasSpecificData(setups[t]) ||
      (savedMeta.ids[t] && timingDataBySessionId[savedMeta.ids[t]!])
    );

  const isRealSession = (t: SetupType) => {
    if (deletedSessionSlots[t]) return false;
    if (!savedMeta.name && DEFAULT_SESSION_SLOTS.includes(t)) return true;
    if (isDefaultRaceSessionType(t) && savedMeta.ids[t]) return true;
    const intentionalLabel = sessionLabels[t]?.trim();
    if (!intentionalLabel || isGeneratedSessionPlaceholder(intentionalLabel)) return false;
    return Boolean(savedMeta.ids[t] || addedSessionSlots[t] || sessionHasPayload(t));
  };


  // Reconnect only replays operations recorded by this authenticated owner.
  const drainQueue = useCallback(async (): Promise<void> => {
    if (!user) return;
    const ownerId = user.id;
    setDrainingOwner(ownerId);
    setSyncError(null);
    try {
      const failure = await drainOwnedQueue(ownerId, {
        currentUser: async () => {
          const { data, error } = await supabase.auth.getSession();
          if (error) throw error;
          return data.session?.user.id ?? null;
        },
        save: (item, rowId) => item.op === 'update'
          ? dbUpdate(rowId, item.payload)
          : dbInsert({ ...item.payload, id: rowId }),
        changed: () => {
          if (saveAdContext.current.userId === ownerId) setRefreshTrigger(value => value + 1);
        },
      });
      if (saveAdContext.current.userId === ownerId) setPendingCount(readPendingQueue(ownerId).length);
      if (failure && saveAdContext.current.userId === ownerId) {
        setSyncError({ ownerId, message: `Could not sync “${failure.item.setupName}”. ${setupSyncError(failure.error)}` });
      }
    } catch (error) {
      if (saveAdContext.current.userId === ownerId) {
        setSyncError({ ownerId, message: `Could not sync pending setups. ${setupSyncError(error)}` });
      }
    } finally {
      setDrainingOwner(activeOwner => activeOwner === ownerId ? null : activeOwner);
    }
  }, [user, dbInsert, dbUpdate]);

  useEffect(() => {
    setPendingCount(readPendingQueue(user?.id).length);
    const handleOnline = () => { if (user) void drainQueue(); };
    const handleStorage = () => setPendingCount(readPendingQueue(user?.id).length);
    window.addEventListener('online', handleOnline);
    window.addEventListener('storage', handleStorage);
    if (user && readPendingQueue(user.id).length > 0) void drainQueue();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user, drainQueue]);

  // Save ALL three tabs as one "setup file" under a single name.
  const performSave = async (name: string, silent = false) => {
    if (!user) {
      onSignInClick();
      return null;
    }

    // -------------------------------------------------------------------
    // CENTRALIZED TIER ENFORCEMENT (uses tierLimits via checkSavePermission).
    // The effective tier already resolves experimental full-access / admin → 'team', so
    // those accounts bypass every check below automatically. Real users keep
    // their normal Rookie/Pro/Team restrictions.
    // -------------------------------------------------------------------
    if (sportsmanReadOnly || currentClassSaveRestricted) { setSaveMessage('This setup is read-only. Available values, notes and results remain accessible.'); return null; }
    const tier = effectiveTier;
    if (tier !== 'team' && tier !== 'factory') {
      try {
        // Pull a lightweight snapshot of the user's existing race-weekend rows
        // so we can count saves / car types and check the 48h edit lock.
        const { data: summaryRows, error: summaryError } = await supabase.rpc('list_user_setup_summaries');
        let existingRows = Array.isArray(summaryRows) ? summaryRows : [];
        if (summaryError) {
          const { data } = await supabase
            .from('race_setups')
            .select('id, setup_name, setup_type, race_class, created_at, race_schedule_id, race_weekend_id, track_name, race_date')
            .eq('user_id', user.id)
            .limit(300);
          existingRows = data || [];
        }

        existingRows = existingRows.filter((r: any) => !r.archived_at).filter((r: any) => tier === 'sportsman' || !classLocksEnabled ||
          String(r.race_class || '').trim().toLowerCase() === selectedCar.trim().toLowerCase());
        const rows = (existingRows || []).filter(
          (r: any) => (r.setup_type || 'base') !== 'base_template'
        );

        const raceWeekendNames = new Set(
          rows
            .map((r: any) => (r.setup_name || '').trim())
            .filter((n: string) => n !== '')
        );
        // Car-type lock must consider EVERY saved car type for this user —
        // race-weekend saves (base/heat/main) AND base templates. Counting only
        // race-weekend rows here was the bug that let a Pro user save one car
        // type as a race weekend and a different car type as a base template.
        const existingCarTypes = Array.from(
          new Set(
            (existingRows || [])
              .map((r: any) => (r.race_class || '').trim())
              .filter(Boolean)
          )
        ) as string[];


        const savedIds = new Set(Object.values(savedMeta.ids).filter(Boolean));
        const fileRows = rows.filter((row: any) => {
          if (savedMeta.raceWeekendId) return row.race_weekend_id === savedMeta.raceWeekendId;
          if (savedIds.has(row.id)) return true;
          if (savedMeta.raceScheduleId) return row.race_schedule_id === savedMeta.raceScheduleId;
          if (currentSetup.trackName && currentSetup.raceDate) {
            return String(row.track_name || '').trim().toLowerCase() === currentSetup.trackName.trim().toLowerCase() &&
              row.race_date === currentSetup.raceDate;
          }
          return String(row.setup_name || '').trim() === name.trim();
        });
        const weekendIds = new Set(rows.map((row: any) => row.race_weekend_id || row.setup_name).filter(Boolean));
        const fileExists = fileRows.length > 0 || savedIds.size > 0;
        const newCarType = currentSetup.raceClass || selectedCar || '';

        const perm = checkSavePermission({
          activeCarType: selectedCar,
          tier,
          kind: 'race_weekend',
          isExistingSave: fileExists,
          existingRaceWeekendCount: Math.max(raceWeekendNames.size, weekendIds.size),
          existingBaseSetupCount: 0,
          existingCarTypes,
          newCarType,
        });
        if (!perm.allowed) {
          if (!silent) {
            if (perm.reason === 'car_type_locked') {
              setClassLockNoticeOpen(true);
            } else {
              setSaveMessage(perm.upgradeText);
              setTimeout(() => setSaveMessage(''), 8000);
            }
          }
          setSaving(false);
          return null;
        }

        // 48-HOUR EDIT LOCK (Rookie): existing saves older than the lock window
        // can no longer be EDITED. They remain viewable + deletable elsewhere.
        if (fileExists) {
          const earliest = fileRows
            .map((r: any) => r.created_at)
            .filter(Boolean)
            .sort()[0];
          if (isRaceWeekendEditLocked(tier, earliest)) {
            if (!silent) {
              setSaveMessage(
                'This race weekend is locked (over 48 hours old) and can no longer be edited on the Rookie plan. It stays viewable and can still be deleted. Upgrade to Pro to remove the 48-hour lock.'
              );
              setTimeout(() => setSaveMessage(''), 8000);
            }
            setSaving(false);
            return null;
          }
        }
      } catch {
        if (!silent) {
          setSaveMessage('Could not verify your saved car classes. Please try again.');
          setTimeout(() => setSaveMessage(''), 5000);
        }
        setSaving(false);
        return null;
      }
    }

    setSaving(true);
    if (!silent) setSaveMessage('');
    try {
      const isRename = savedMeta.name && savedMeta.name.trim() !== name.trim();
      const newIds: Partial<Record<SetupType, string>> = {};
      let queuedAny = false;
      let persistedAny = false;
      let raceWeekendId = savedMeta.raceWeekendId;

      const saveTabs = ALL_SLOTS.filter(tabKey => {
        if (deletedSessionSlots[tabKey]) return false;
        if (isRealSession(tabKey)) return true;
        return !savedMeta.name && tabKey === activeTab && tabHasData(setups[tabKey]);
      });

      for (const tabKey of saveTabs) {
        const setup = setups[tabKey];
        const existingId = savedMeta.ids[tabKey];
        const stableRowId = existingId || crypto.randomUUID();
        const pendingInsert = readPendingQueue(user.id).some(item => item.op === 'insert' && item.payload.id === stableRowId);
        const isInsert = !existingId || pendingInsert;
        if (!tabHasData(setup) && !existingId && !isRealSession(tabKey)) continue;

        const payload = { ...buildPayload(setup, tabKey, name), ...(raceWeekendId ? { race_weekend_id: raceWeekendId } : {}), ...(isInsert ? { id: stableRowId } : {}) };
        const pending = enqueuePending({
          ownerId: user.id, op: isInsert ? 'insert' : 'update',
          rowId: isInsert ? undefined : existingId,
          setupType: tabKey, setupName: name, payload,
        });
        setSavedMeta(prev => ({ ...prev, ids: { ...prev.ids, [tabKey]: stableRowId } }));
        try {
          let result: any;
          if (!isInsert) {
            result = await dbUpdate(existingId, payload);
          } else {
            result = await dbInsert(payload);
          }
          confirmPendingSave(pending, result);
          removePending(pending.id, user.id);
          newIds[tabKey] = result.id;
          persistedAny = true;
          raceWeekendId = result.race_weekend_id || raceWeekendId;
          setSavedMeta(prev => ({ ...prev, ids: { ...prev.ids, [tabKey]: result.id }, raceWeekendId }));
        } catch (err: any) {
          if (isNetworkError(err)) {
            // The write-ahead queue already preserves this operation.
            queuedAny = true;
            // Preserve existing id if any so UI still shows linkage
            newIds[tabKey] = stableRowId;
          } else {
            throw err;
          }
        }
      }

      setSavedMeta({ name, ids: { ...savedMeta.ids, ...newIds }, raceScheduleId: savedMeta.raceScheduleId, raceWeekendId, createdAt: savedMeta.createdAt || new Date().toISOString() });
      const rememberedId = newIds[activeTab] || savedMeta.ids[activeTab] || Object.values(newIds)[0] || Object.values(savedMeta.ids)[0];
      if (rememberedId) {
        try { localStorage.setItem(lastOpenedSetupKey(user.id), String(rememberedId)); } catch {}
      }
      setSetups(prev => {
        const next = { ...prev };
        (Object.keys(next) as SetupType[]).forEach(t => { next[t] = { ...next[t], setup_name: name }; });
        return next;
      });

      setRefreshTrigger(prev => prev + 1);
      if (!silent) {
        if (queuedAny) {
          setSaveMessage(`Offline — "${name}" will sync when you reconnect`);
        } else {
          const wasUpdate = savedMeta.name && !isRename;
          setSaveMessage(wasUpdate ? `Updated "${name}"` : `Saved "${name}"`);
        }
        setTimeout(() => setSaveMessage(''), 4000);
      }
      // Preserve the truthy success result for queued saves and existing callers,
      // while distinguishing a confirmed database save for advertising only.
      if (persistedAny && !queuedAny) {
        trackEvent('race_setup_saved');
        trackEvent(Object.values(savedMeta.ids).some(Boolean) ? 'race_setup_updated' : 'race_setup_created');
      }
      return { persisted: persistedAny && !queuedAny, queued: queuedAny };
    } catch (err: any) {
      setSaveMessage('Error saving. ' + (err.message === 'SETUP_SIGN_IN_REQUIRED' ? setupSyncError(err) : err.message || 'Unknown error'));
      return null;
    } finally {
      if (saveAdContext.current.userId === user.id) setPendingCount(readPendingQueue(user.id).length);
      setSaving(false);
    }
  };



  // Save button → open the save modal. Logged-in users on ANY plan (including
  // Rookie/free) may save; the centralized tier check inside performSave decides
  // whether each save is allowed and surfaces an upgrade prompt if a limit is hit.
  const handleSaveClick = async () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) { setSaveMessage('This setup is read-only.'); return; }
    if (!user) {
      // First-save by an unregistered user: ask them to sign in before saving.
      try { localStorage.setItem('pending_plan_redirect', '1'); } catch {}
      onSignInClick();
      return;
    }
    if (currentClassSaveRestricted) {
      setClassLockNoticeOpen(true);
      return;
    }
    setSaveModalOpen(true);
  };



  const handleSaveModalSubmit = async (name: string) => {
    const adTicket = nativeAds.beginManualSave(user?.id ?? null);
    const result = await performSave(name);
    if (result) {
      const context = saveAdContext.current;
      const outcome = { ...result,
        editing: !context.saveModalOpen || context.activeView !== 'setup' || context.userId !== user?.id };
      if (!outcome.editing) pendingSaveAd.current = { ticket: adTicket, userId: user?.id, outcome };
      else nativeAds.completeManualSave(adTicket, outcome);
      setSaveModalOpen(false);
      // If this save was triggered by "New Setup" flow, clear afterwards
      if (saveThenClear) {
        setSaveThenClear(false);
        doClearAllTabs();
      }
    } else nativeAds.completeManualSave(adTicket, { persisted: false, queued: false, editing: true });
  };

  const handleSaveModalClose = () => {
    setSaveModalOpen(false);
    // If user cancels while in saveThenClear flow, abort the clear
    if (saveThenClear) setSaveThenClear(false);
  };

  // Class selection alone must not autosave a restored named draft. The
  // existing autosave resumes when the user explicitly enters the editor.
  useEffect(() => {
    if (!user || (landingRequest > 0 && activeView !== 'setup')) return;
    const interval = setInterval(() => {
      if (savedMeta.name) {
        performSave(savedMeta.name, true).then((r) => {
          if (r) setLastAutoSave(new Date());
        });
      }
    }, AUTOSAVE_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, savedMeta, setups, customFields, landingRequest, activeView]);

  const handleShareCurrent = async () => {
    if (!user) {
      onSignInClick();
      return;
    }
    if (!savedMeta.name) {
      setSaveMessage('Save this setup before sharing.');
      setSaveModalOpen(true);
      setTimeout(() => setSaveMessage(''), 5000);
      return;
    }

    setSaving(true);
    try {
      const saved = await performSave(savedMeta.name);
      if (!saved) {
        setSaving(false);
        return;
      }

      let query = supabase
        .from('race_setups')
        .select('*')
        .eq('user_id', user.id);

      const existingId = savedMeta.ids[activeTab];
      if (existingId) {
        query = query.eq('id', existingId);
      } else {
        query = query
          .eq('setup_name', savedMeta.name)
          .eq('setup_type', activeTab)
          .order('created_at', { ascending: false })
          .limit(1);
      }

      const { data: result, error } = await query.maybeSingle();
      if (error) throw error;
      if (!result) throw new Error('Save this session before sharing.');
      setRefreshTrigger(prev => prev + 1);
      setShareModalSetup(result);
    } catch (err: any) {
      setSaveMessage('Error: ' + (err.message || 'Unknown error'));
    }
    setSaving(false);
  };

  const loadSetupIntoState = (setup: any): SetupState => {
    return {
      trackName: setup.track_name || '',
      raceDate: setup.race_date || '',
      raceClass: setup.race_class || '',
      [CUSTOM_SHEET_KEY]: customSheetFromRow(setup),
      trackShape: setup.track_shape || '',
      trackLength: setup.track_length || '',

      trackCondition: setup.track_condition || '',
      latitude: setup.latitude?.toString() || '',
      longitude: setup.longitude?.toString() || '',
      temperature: setup.temperature?.toString() || '',
      humidity: setup.humidity?.toString() || '',
      windSpeed: setup.wind_speed?.toString() || '',
      windDirection: setup.wind_direction || '',
      cross_weight: setup.cross_weight?.toString() || '',
      toe: setup.toe || '',
      toe_direction: setup.toe_direction || '',
      front_ride_height: setup.front_ride_height?.toString() || '',
      rear_ride_height: setup.rear_ride_height?.toString() || '',
      stagger: setup.stagger?.toString() || '',
      rf_caster: setup.rf_caster?.toString() || '',
      rf_camber: setup.rf_camber?.toString() || '',
      rf_pressure: setup.rf_pressure?.toString() || '',
      rf_shock: setup.rf_shock || '',
      rf_spring: setup.rf_spring?.toString() || '',
      rf_wheel_offset: setup.rf_wheel_offset || '',
      rf_cw_turns: setup.rf_cw_turns || '',
      lf_caster: setup.lf_caster?.toString() || '',
      lf_camber: setup.lf_camber?.toString() || '',
      lf_pressure: setup.lf_pressure?.toString() || '',
      lf_shock: setup.lf_shock || '',
      lf_spring: setup.lf_spring?.toString() || '',
      lf_wheel_offset: setup.lf_wheel_offset || '',
      lf_cw_turns: setup.lf_cw_turns || '',
      lr_tire_size: setup.lr_tire_size || '',
      lr_pressure: setup.lr_pressure?.toString() || '',
      lr_shock: setup.lr_shock || '',
      lr_spring: setup.lr_spring?.toString() || '',
      lr_wheel_offset: setup.lr_wheel_offset || '',
      lr_cw_turns: setup.lr_cw_turns || '',
      rr_tire_size: setup.rr_tire_size || '',
      rr_pressure: setup.rr_pressure?.toString() || '',
      rr_shock: setup.rr_shock || '',
      rr_spring: setup.rr_spring?.toString() || '',
      rr_wheel_offset: setup.rr_wheel_offset || '',
      rr_cw_turns: setup.rr_cw_turns || '',
      lr_trailing_arm: setup.lr_trailing_arm?.toString() || '',
      rr_trailing_arm: setup.rr_trailing_arm?.toString() || '',
      third_link: setup.third_link || '',
      panhard_bar: setup.panhard_bar || '',
      gear_ratio: setup.gear_ratio || '',
      entry_handling: setup.entry_handling || '',
      mid_handling: setup.mid_handling || '',
      exit_handling: setup.exit_handling || '',
      notes: setup.notes || '',
      session_fastest_lap: setup.session_fastest_lap || '',
      session_slowest_lap: setup.session_slowest_lap || '',
      setup_name: setup.setup_name || '',
      top_wing_angle: '', top_wing_offset: '', nose_wing_angle: '',
      side_boards: '', nerf_bar_height: '',
      front_sprocket: '', rear_sprocket: '', chain_tension: '',
      front_axle: '', fuel_mixture: '', bumper_height: '',
      total_weight: '', left_side_pct: '', rear_weight_pct: '',
      lead_location: '', lead_weight: '',
      ...libraryFieldsFromRow(setup),
    };
  };

  // Load the whole "file" — all rows sharing the same setup_name
  const handleLoadSetup = async (setup: any) => {
    if (!canAccessSetupClass(setup.race_class)) return;
    if (
      !setupPolicies2027 && classLocksEnabled &&
      String(setup?.race_class || '').trim().toLowerCase() !== selectedCar.trim().toLowerCase()
    ) {
      setClassLockNoticeOpen(true);
      return;
    }
    if (isBaseTemplateSetup(setup)) {
      setBaseTemplateToEdit(setup);
      setActiveView('create-base');
      return;
    }
    if (user && setup?.id) {
      try { localStorage.setItem(lastOpenedSetupKey(user.id), String(setup.id)); } catch {}
    }
    const name = setup.setup_name || setup.track_name || '';
    const raceScheduleId = normalizedText(
      setup.race_schedule_id ||
      setup.__raceScheduleId ||
      setup.__groupSetups?.find((row: any) => row?.race_schedule_id)?.race_schedule_id,
    ) || undefined;
    // Fully-keyed (6-slot) so extra slots are present but blank.
    const newSetups: Record<SetupType, SetupState> = emptyAllSetups();
    const newIds: Partial<Record<SetupType, string>> = {};
    const newLabels: Partial<Record<SetupType, string>> = {};
    const newOrders: Partial<Record<SetupType, number>> = {};
    const loadedSavedSessions: Partial<Record<SetupType, boolean>> = {};
    let earliestCreatedAt: string | undefined;

    const loadSiblingRow = (row: any) => {
      if (!isValidSavedRaceSession(row as RaceWeekendSessionRow)) return;
      if (row.created_at && (!earliestCreatedAt || row.created_at < earliestCreatedAt)) earliestCreatedAt = row.created_at;
      const t = ALL_SLOTS.includes(row.setup_type as SetupType) ? (row.setup_type as SetupType) : 'base';
      if (!ALL_SLOTS.includes(t)) return;
      if (newIds[t]) return; // prefer clicked/first-loaded row per slot
      newSetups[t] = loadSetupIntoState(row);
      newIds[t] = row.id;
      if (row.session_label) newLabels[t] = row.session_label;
      if (row.session_order) newOrders[t] = Number(row.session_order);
      loadedSavedSessions[t] = true;
    };

    // Seed at least the clicked row
    const clickedType = ALL_SLOTS.includes(setup.setup_type as SetupType) ? (setup.setup_type as SetupType) : 'base';
    loadSiblingRow(setup);

    const hasExplicitGroup = Array.isArray(setup.__groupSetups);
    if (hasExplicitGroup) {
      [...setup.__groupSetups]
        .sort((a, b) => {
          const aType = ALL_SLOTS.includes(a.setup_type as SetupType) ? (a.setup_type as SetupType) : 'base';
          const bType = ALL_SLOTS.includes(b.setup_type as SetupType) ? (b.setup_type as SetupType) : 'base';
          return Number(a.session_order ?? DEFAULT_ORDER[aType]) - Number(b.session_order ?? DEFAULT_ORDER[bType]);
        })
        .forEach(loadSiblingRow);
    }

    // Fetch the exact race weekend so the page and landing card resolve the same rows.
    if (user && name && !hasExplicitGroup) {
      try {
        let siblingQuery = supabase
          .from('race_setups')
          .select('*')
          .eq('user_id', user.id);
        if (raceScheduleId) {
          siblingQuery = siblingQuery.eq('race_schedule_id', raceScheduleId);
        } else if (setup.race_date && setup.track_name) {
          siblingQuery = siblingQuery
            .eq('race_date', setup.race_date)
            .eq('track_name', setup.track_name);
        } else {
          siblingQuery = siblingQuery.eq('setup_name', name);
        }
        const { data } = await siblingQuery.order('created_at', { ascending: false });
        if (data) {
          for (const row of data) {
            loadSiblingRow(row);
          }
        }
      } catch {}
    }

    // Apply custom fields from clicked row
    if (setup.custom_fields) {
      Object.entries(setup.custom_fields).forEach(([key, value]) => {
        const existing = customFields.find(f => f.name === key);
        if (existing) {
          newSetups[clickedType][`custom_${existing.id}`] = value as string;
        }
      });
    }

    if (effectiveTier === 'sportsman') {
      // Use the immutable server clock even when the earliest session was deleted.
      // An unavailable testing RPC leaves Sportsman read-only, never unlocked.
      const { data, error } = await supabase.rpc('get_onlyfast_2027_setup_edit_state', { p_setup_id: setup.id });
      earliestCreatedAt = !error && typeof data?.created_at === 'string' && Number.isFinite(Date.parse(data.created_at))
        ? data.created_at : undefined;
    }
    setSetups(newSetups);
    setSavedMeta({ name, ids: newIds, raceScheduleId, raceWeekendId: setup.race_weekend_id || undefined, createdAt: earliestCreatedAt });
    setTimingDataBySessionId({});
    setSessionLabels(newLabels);
    setSessionOrders(newOrders);
    setDeletedSessionSlots({});
    setAddedSessionSlots(loadedSavedSessions);
    const displayable = ALL_SLOTS
      .filter(t =>
        !!newIds[t] && (
          t === clickedType ||
          loadedSavedSessions[t] ||
          (newLabels[t] && newLabels[t] !== TAB_LABELS[t].short) ||
          sessionHasSpecificData(newSetups[t])
        )
      )
      .sort((a, b) => (newOrders[a] ?? DEFAULT_ORDER[a]) - (newOrders[b] ?? DEFAULT_ORDER[b]));
    trackEvent('race_setup_opened', { car_class: setup.race_class || selectedCar });
    setActiveTab(displayable.includes(clickedType) ? clickedType : (displayable[0] || clickedType));
    setActiveView('setup');
  };



  // Called by ScanTimingScreen after it successfully writes timing_data
  // back to race_setups. Refreshes the visible TimingDataDisplay card for the
  // tab whose setup row was just updated.
  const syncMainEventResultToSchedule = useCallback(async (
    setupType: unknown,
    timingData?: TimingData | null,
    raceScheduleId?: unknown,
    options: { onlyIfMissing?: boolean } = {},
  ) => {
    if (!user) return 'no-user' as const;
    const decision = buildScheduleFinishSyncDecision(setupType, timingData, raceScheduleId);
    if (decision.status !== 'ready') {
      if (decision.status === 'missing-schedule-id' && import.meta.env.DEV) {
        console.warn('[OnlyFast] Main timing was saved without a race_schedule_id; Schedule was not changed.');
      }
      return decision.status;
    }

    try {
      const { data: current, error: currentError } = await supabase
        .from('race_schedule')
        .select('id,finishing_position,race_seasons(archived_at)')
        .eq('user_id', user.id)
        .eq('id', decision.raceScheduleId)
        .maybeSingle()
        .returns<SeasonalRaceEntry>();
      if (currentError) throw currentError;
      if (!current) throw new Error('The linked schedule event no longer exists.');
      if (current.race_seasons?.archived_at) return 'archived-season' as const;
      if (options.onlyIfMissing && !isBlankScheduleFinishingPosition(current.finishing_position)) return 'already-populated' as const;

      const { data, error } = await supabase
        .from('race_schedule')
        .update({
          finishing_position: decision.finishingPosition,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)
        .eq('id', decision.raceScheduleId)
        .select('id,race_date,track,finishing_position');

      if (error?.code === '42501' && error.message.startsWith('This season is archived')) return 'archived-season' as const;
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('The linked schedule event could not be updated.');

      const updatedById = new Map((data as { id: string; race_date: string; track: string; finishing_position: string | null }[]).map(row => [row.id, row]));
      setScheduleRows(prev => prev.map(row => updatedById.has(row.id) ? { ...row, ...updatedById.get(row.id) } : row));
      return 'updated' as const;
    } catch (error) {
      if (import.meta.env.DEV) console.warn('[OnlyFast] Schedule finishing-position sync failed.', error);
      setSaveMessage('Timing data was saved, but the Schedule finishing position could not be updated.');
      setTimeout(() => setSaveMessage(''), 6000);
      return 'error' as const;
    }
  }, [user]);

  const handleTimingDataSaved = useCallback((
    setupId: string,
    timingData: any,
    session: { setupType?: string | null; raceScheduleId?: string | null },
  ) => {
    const sessionTiming = attachTimingDataToSession(timingData, setupId);
    setTimingDataBySessionId(prev => ({ ...prev, [setupId]: sessionTiming }));
    const tab = (Object.keys(savedMeta.ids) as SetupType[])
      .find(t => savedMeta.ids[t] === setupId);
    const stableSetupType = normalizedText(session.setupType || tab);
    if (stableSetupType !== 'main') return;
    void syncMainEventResultToSchedule(
      stableSetupType,
      sessionTiming,
      session.raceScheduleId,
    );
  }, [savedMeta.ids, syncMainEventResultToSchedule]);


  const handleCopyLastSetup = () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    const sourceTab: SetupType = activeTab === 'heat' ? 'base' : activeTab === 'main' ? 'heat' : 'base';
    const source = setups[sourceTab];
    setSetups(prev => ({
      ...prev,
      [activeTab]: {
        ...source,
        ...emptyRoadTrackFeedback(),
        entry_handling: '',
        mid_handling: '',
        exit_handling: '',
        notes: '',
        session_fastest_lap: '',
        session_slowest_lap: '',
        setup_name: prev[activeTab].setup_name,
      },
    }));
  };

  const handleCopyFromPastSetup = (setup: any) => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    if (!canAccessSetupClass(setup.race_class) || !areSetupSheetsCompatible(setup.race_class, setups[activeTab].raceClass || selectedCar)) return;
    const loaded = loadSetupIntoState(setup);
    const current = setups[activeTab];
    setSetups(prev => ({
      ...prev,
      [activeTab]: {
        ...loaded,
        trackName: current.trackName,
        raceDate: current.raceDate,
        raceClass: current.raceClass,
        trackCondition: current.trackCondition,
        latitude: current.latitude,
        longitude: current.longitude,
        temperature: current.temperature,
        humidity: current.humidity,
        windSpeed: current.windSpeed,
        windDirection: current.windDirection,
        ...emptyRoadTrackFeedback(),
        entry_handling: '',
        mid_handling: '',
        exit_handling: '',
        session_fastest_lap: '',
        session_slowest_lap: '',
        setup_name: current.setup_name,
      },
    }));
    setShowCopyFromPast(false);
  };

  // Apply a base template to the Hot Laps setup
  const handleApplyBaseTemplate = (template: any) => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    if (!canAccessSetupClass(template.race_class) || !areSetupSheetsCompatible(template.race_class, setups.base.raceClass || selectedCar)) return;
    const loaded = loadSetupIntoState(template);
    if (template.custom_fields) {
      Object.entries(template.custom_fields).forEach(([key, value]) => {
        const existing = customFields.find(f => f.name === key);
        if (existing) loaded[`custom_${existing.id}`] = value as string;
      });
    }
    const current = setups.base;
    setSetups(prev => ({
      ...prev,
      base: {
        ...loaded,
        trackName: current.trackName,
        raceDate: current.raceDate,
        raceClass: current.raceClass || loaded.raceClass,
        trackCondition: current.trackCondition,
        latitude: current.latitude,
        longitude: current.longitude,
        temperature: current.temperature,
        humidity: current.humidity,
        windSpeed: current.windSpeed,
        windDirection: current.windDirection,
        ...emptyRoadTrackFeedback(),
        entry_handling: '',
        mid_handling: '',
        exit_handling: '',
        session_fastest_lap: '',
        session_slowest_lap: '',
        setup_name: current.setup_name,
      },
    }));
    const tplName = (template.setup_name || 'Base Template').replace(/^\[BASE TEMPLATE\]\s*/, '');
    setBaseTemplateMessage(`Applied base template: ${tplName}`);
    setTimeout(() => setBaseTemplateMessage(''), 4000);
    setActiveTab('base');
    setActiveView('setup');
  };

  const doClearAllTabs = () => {
    const today = new Date().toISOString().split('T')[0];
    // Reset to a fully-keyed (6-slot) blank workspace so extra session slots are
    // never left undefined.
    const cleared = emptyAllSetups();
    (Object.keys(cleared) as SetupType[]).forEach(t => {
      cleared[t] = { ...cleared[t], raceClass: selectedCar, raceDate: today };
    });
    setSetups(cleared);
    setSavedMeta({ name: undefined, ids: {}, raceScheduleId: undefined });
    setTimingDataBySessionId({});
    setSessionLabels({});
    setSessionOrders({});
    setDeletedSessionSlots({});
    setAddedSessionSlots({});
    setActiveTab('base');
    setActiveView('setup');
  };



  // Does the current workspace have any data worth prompting to save?
  const workspaceHasData = (): boolean => {
    return (['base', 'heat', 'main'] as SetupType[]).some(t => tabHasData(setups[t]));
  };

  // "New Setup" — offer to save first
  const handleNewSetupClick = () => {
    // If already on setup view and workspace is empty, just ensure we're clean
    if (!workspaceHasData() && !savedMeta.name) {
      setDeletedSessionSlots({});
      setAddedSessionSlots({});
      setActiveView('setup');
      return;
    }
    setNewSetupPromptOpen(true);
  };

  const handleNewSetupSaveFirst = () => {
    setNewSetupPromptOpen(false);
    if (!user) {
      onSignInClick();
      return;
    }
    setSaveThenClear(true);
    setSaveModalOpen(true);
  };

  const handleNewSetupDiscard = () => {
    setNewSetupPromptOpen(false);
    doClearAllTabs();
  };

  const handleClearSetup = () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) return;
    const label = labelForTab(activeTab);
    if (!confirm(`Clear the ${label} tab?`)) return;
    setSetups(prev => ({
      ...prev,
      [activeTab]: { ...emptySetup(), raceClass: selectedCar, raceDate: new Date().toISOString().split('T')[0], setup_name: prev[activeTab].setup_name },
    }));
  };

  // ---- Per-session label + management (active session page) ----------------
  // Display label for a tab: custom label wins, else the canonical short name.
  const labelForTab = (t: SetupType) =>
    sessionLabels[t]?.trim() || (isDefaultRaceSessionType(t) ? TAB_LABELS[t].short : '');
  const fullLabelForTab = (t: SetupType) =>
    sessionLabels[t]?.trim() || (isDefaultRaceSessionType(t) ? TAB_LABELS[t].full : '');

  // Does a tab represent an existing session? Defaults are real; blank extra
  // slots are not, even if older state gave them a generated placeholder name.
  const sessionExists = (t: SetupType) => {
    return isRealSession(t);
  };

  // Display saved race-day sessions only when they are real sessions. This keeps
  // deleted default sessions from reappearing as gray/blank tabs, and hides old
  // polluted standby rows that have no user data and no intentional label.
  const isDisplayableSession = (t: SetupType) => {
    return sessionExists(t);
  };

  // Open the pencil menu's Rename option.
  const openRenameSession = () => {
    setSessionMenuOpen(false);
    setRenameValue(labelForTab(activeTab));
    setRenameError(null);
    setRenameOpen(true);
  };

  const submitRenameSession = async () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) { setRenameError('This session is read-only.'); return; }
    const name = renameValue.trim();
    if (!name) { setRenameError('Session name cannot be empty.'); return; }
    // Prevent duplicate names within this race day (other active tabs).
    const dup = ALL_SLOTS.some(
      t => t !== activeTab && isDisplayableSession(t) && labelForTab(t).toLowerCase() === name.toLowerCase()
    );
    if (dup) { setRenameError('A session with that name already exists for this race day.'); return; }

    // Persist immediately if this session already has a saved DB row.
    const id = savedMeta.ids[activeTab];
    if (id) {
      try {
        await dbUpdate(id, { session_label: name });
        setRefreshTrigger(prev => prev + 1);
      } catch (error) { setRenameError(error instanceof Error ? error.message : 'Could not rename this session.'); return; }
    }
    setSessionLabels(prev => ({ ...prev, [activeTab]: name }));
    setRenameOpen(false);
  };

  // Delete the currently active session only.
  const openDeleteSession = () => {
    setSessionMenuOpen(false);
    setDeleteOpen(true);
  };

  const clearSessionSlot = (tab: SetupType, markDeleted = true) => {
    const sessionId = savedMeta.ids[tab];
    setSetups(prev => ({
      ...prev,
      [tab]: { ...emptySetup(), raceClass: selectedCar },
    }));
    setSavedMeta(prev => {
      const ids = { ...prev.ids };
      delete ids[tab];
      return { name: prev.name, ids, raceScheduleId: prev.raceScheduleId, raceWeekendId: prev.raceWeekendId };
    });
    setSessionLabels(prev => {
      const next = { ...prev };
      delete next[tab];
      return next;
    });
    setAddedSessionSlots(prev => {
      const next = { ...prev };
      delete next[tab];
      return next;
    });
    setSessionOrders(prev => {
      const next = { ...prev };
      delete next[tab];
      return next;
    });
    setTimingDataBySessionId(prev => {
      const next = { ...prev };
      if (sessionId) delete next[sessionId];
      return next;
    });
    setDeletedSessionSlots(prev => {
      const next = { ...prev };
      if (markDeleted) next[tab] = true;
      else delete next[tab];
      return next;
    });
  };

  const submitDeleteSession = async () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) { setSaveMessage('This session is read-only.'); return; }
    setDeleteBusy(true);
    const deletedTab = activeTab;
    const deletedId = savedMeta.ids[deletedTab];
    if (deletedId) {
      if (!user) {
        setDeleteBusy(false);
        setDeleteOpen(false);
        setSaveMessage('Error deleting session: Please sign in and try again');
        setTimeout(() => setSaveMessage(''), 5000);
        return;
      }
      try {
        const { error } = await supabase
          .from('race_setups')
          .delete()
          .eq('id', deletedId)
          .eq('user_id', user.id);
        if (error) throw error;
      } catch (err: any) {
        setDeleteBusy(false);
        setDeleteOpen(false);
        setSaveMessage('Error deleting session: ' + (err?.message || 'Please try again'));
        setTimeout(() => setSaveMessage(''), 5000);
        return;
      }
    }

    const deletedOrder = orderOf(deletedTab);
    const remaining = ALL_SLOTS.filter(
      t => t !== deletedTab && isDisplayableSession(t)
    ).sort((a, b) => orderOf(a) - orderOf(b));
    const replacement =
      remaining.find(t => orderOf(t) > deletedOrder) ||
      remaining[remaining.length - 1];


    setDeleteBusy(false);
    setDeleteOpen(false);
    setDeletedSessionSlots(prev => ({ ...prev, [deletedTab]: true }));
    if (deletedId) {
      setSavedSetupsList(prev => prev.filter(setup => setup.id !== deletedId));
    }
    setRefreshTrigger(prev => prev + 1);

    if (remaining.length === 0) {
      // Last real session: clear the saved race-day container completely.
      const cleared = emptyAllSetups();
      (Object.keys(cleared) as SetupType[]).forEach(t => {
        cleared[t] = { ...cleared[t], raceClass: selectedCar };
      });
      setSetups(cleared);
      setSavedMeta({ name: undefined, ids: {}, raceScheduleId: undefined });
      setTimingDataBySessionId({});
      setSessionLabels({});
      setSessionOrders({});
      setAddedSessionSlots({});
      setDeletedSessionSlots({});
      setActiveTab('base');
      setActiveView('setup');
      setSaveMessage('Session deleted');
      setTimeout(() => setSaveMessage(''), 4000);
      return;
    }

    // Clear just this slot and move to another available real session.
    clearSessionSlot(deletedTab, true);
    if (replacement) setActiveTab(replacement);
  };

  // Add a new session (plus button in the horizontal selector).
  const openAddSession = () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) { setSaveMessage('This setup is read-only.'); return; }
    setSessionMenuOpen(false);
    setAddSessionValue('');
    setAddSessionError(null);
    setAddSessionOpen(true);
  };

  const submitAddSession = () => {
    if (sportsmanReadOnly || currentClassSaveRestricted) { setAddSessionError('This setup is read-only.'); return; }
    const name = addSessionValue.trim();
    if (!name) { setAddSessionError('Session name cannot be empty.'); return; }
    const dup = ALL_SLOTS.some(
      t => isDisplayableSession(t) && labelForTab(t).toLowerCase() === name.toLowerCase()
    );
    if (dup) { setAddSessionError('A session with that name already exists for this race day.'); return; }

    // Enforce the 6-session-per-race-day maximum.
    if (ALL_SLOTS.filter(t => isDisplayableSession(t)).length >= MAX_SESSIONS) {
      setAddSessionError('Maximum of 6 sessions reached for this race day.');
      return;
    }

    // Find a free stable slot key so the new session joins the menu at the end.
    const extraSlots = ALL_SLOTS.filter(t => !DEFAULT_SESSION_SLOTS.includes(t));
    const freeType =
      extraSlots.find(t => !isDisplayableSession(t)) ||
      DEFAULT_SESSION_SLOTS.find(t => deletedSessionSlots[t] && !isDisplayableSession(t)) ||
      ALL_SLOTS.find(t => !isDisplayableSession(t));
    if (!freeType) {
      setAddSessionError('Maximum of 6 sessions reached for this race day.');
      return;
    }

    // Next available session_order (max existing order + 1, capped at 6).
    const existingOrders = ALL_SLOTS.filter(t => isDisplayableSession(t)).map(t => orderOf(t));
    const nextOrder = (existingOrders.length ? Math.max(...existingOrders) : 0) + 1;

    // New blank session sharing this race day's metadata (track/date/class).
    const today = new Date().toISOString().split('T')[0];
    setSetups(prev => ({
      ...prev,
      [freeType]: {
        ...emptySetup(),
        trackName: currentSetup.trackName,
        raceDate: currentSetup.raceDate || today,
        raceClass: currentSetup.raceClass || selectedCar,
        trackCondition: currentSetup.trackCondition,
        latitude: currentSetup.latitude,
        longitude: currentSetup.longitude,
        temperature: currentSetup.temperature,
        humidity: currentSetup.humidity,
        windSpeed: currentSetup.windSpeed,
        windDirection: currentSetup.windDirection,
        setup_name: currentSetup.setup_name,
      },
    }));
    setSessionLabels(prev => ({ ...prev, [freeType]: name }));
    setSessionOrders(prev => ({ ...prev, [freeType]: nextOrder }));
    setAddedSessionSlots(prev => ({ ...prev, [freeType]: true }));
    setDeletedSessionSlots(prev => {
      const next = { ...prev };
      delete next[freeType];
      return next;
    });
    setAddSessionOpen(false);
    // Make the new session active so it joins the swipe view immediately.
    setActiveTab(freeType);
  };



  // The session_order for a slot: explicit value wins, else the canonical default.
  const orderOf = (t: SetupType) => sessionOrders[t] ?? DEFAULT_ORDER[t];

  // The sessions that actually exist for this race day, ordered by session_order.
  // Saved race days render only real persisted/user-created sessions; brand-new
  // unsaved workspaces still start with the normal Hot Laps / Heat / Main tabs.
  const shouldShowDefaultSessions = !savedMeta.name;
  const orderedSessions: SetupType[] = ALL_SLOTS
    .filter(t =>
      isDisplayableSession(t) ||
      (shouldShowDefaultSessions && DEFAULT_SESSION_SLOTS.includes(t) && !deletedSessionSlots[t]) ||
      (t === activeTab && isDisplayableSession(t))
    )
    .sort((a, b) => orderOf(a) - orderOf(b));
  const orderedSessionKey = orderedSessions.join('|');
  orderedSessionsRef.current = orderedSessions;

  useEffect(() => {
    if (!stateLoaded || resumeAttempted || landingRequest > 0) return;
    let cancelled = false;

    const finish = (view: DashboardView, tab?: SetupType) => {
      if (cancelled) return;
      if (tab) setActiveTab(tab);
      setActiveView(view);
      setResumeAttempted(true);
    };

    const restoreSavedRoute = async () => {
      const savedRoute = readSavedDashboardRoute();
      if (selectedCar === CUSTOM_CAR && !savedMeta.name) { finish('setup'); return; }
      if (!savedRoute || Date.now() - savedRoute.timestamp >= IDLE_HOME_TIMEOUT_MS) {
        finish('home');
        return;
      }

      if (savedRoute.view !== 'setup') {
        finish(savedRoute.view);
        return;
      }

      const targetTab = savedRoute.activeTab && ALL_SLOTS.includes(savedRoute.activeTab)
        ? savedRoute.activeTab
        : activeTab;

      if (deletedSessionSlots[targetTab]) {
        finish('home');
        return;
      }

      if (savedRoute.setupId) {
        if (!user) {
          finish('home');
          return;
        }

        try {
          const { data } = await supabase
            .from('race_setups')
            .select('id,setup_type')
            .eq('user_id', user.id)
            .eq('id', savedRoute.setupId)
            .maybeSingle();

          if (!data) {
            finish('home');
            return;
          }

          const dbTab = ALL_SLOTS.includes(data.setup_type as SetupType)
            ? (data.setup_type as SetupType)
            : targetTab;
          finish('setup', dbTab);
          return;
        } catch {
          const localFallbackIsValid =
            savedMeta.ids[targetTab] === savedRoute.setupId ||
            orderedSessions.includes(targetTab) ||
            tabHasData(setups[targetTab]);
          finish(localFallbackIsValid ? 'setup' : 'home', localFallbackIsValid ? targetTab : undefined);
          return;
        }
      }

      const localSetupRouteIsValid =
        !savedMeta.name ||
        orderedSessions.includes(targetTab) ||
        tabHasData(setups[targetTab]);

      finish(localSetupRouteIsValid ? 'setup' : 'home', localSetupRouteIsValid ? targetTab : undefined);
    };

    restoreSavedRoute();

    return () => {
      cancelled = true;
    };
  }, [activeTab, orderedSessionKey, resumeAttempted, savedMeta.name, setups, stateLoaded, user, deletedSessionSlots, landingRequest]);

  useEffect(() => {
    if (activeView !== 'setup') return;
    if (isOnlyFastFilePickerOpen()) {
      return;
    }
    if (orderedSessions.length > 0 && !orderedSessions.includes(activeTab)) {
      setActiveTab(orderedSessions[0]);
    }
  }, [activeView, activeTab, orderedSessionKey]);


  const tabs = orderedSessions.map((key, idx) => ({
    key,
    label: fullLabelForTab(key),
    shortLabel: labelForTab(key),
    icon: String(idx + 1),
  }));

  // Whether another session can still be added (max 6 per race day).
  const sessionCount = orderedSessions.length;
  const canAddSession = sessionCount < MAX_SESSIONS;


  const getAnimationClass = () => {
    if (prefersReducedMotion || !slideDirection) return 'translate-x-0 opacity-100';
    if (slideDirection === 'left') return '-translate-x-8 opacity-0';
    if (slideDirection === 'right') return 'translate-x-8 opacity-0';
    return 'translate-x-0 opacity-100';
  };

  const defaultSaveName = () => {
    const parts: string[] = [];
    if (currentSetup.trackName) parts.push(currentSetup.trackName);
    if (currentSetup.raceDate) parts.push(currentSetup.raceDate);
    return parts.join(' - ') || 'Setup';
  };

  const existingSessionCount = orderedSessions.filter(t => tabHasData(setups[t]) || !!savedMeta.ids[t]).length;
  const sessionStatus = (t: SetupType) => {
    if (setups[t]?.session_finished) return 'complete' as const;
    const sessionId = savedMeta.ids[t];
    if (setups[t]?.session_started || tabHasData(setups[t]) || sessionId || (sessionId && timingDataBySessionId[sessionId])) return 'in-progress' as const;
    return 'not-started' as const;
  };
  const currentWeekendSessions = orderedSessions;
  const archivedRaceIds = new Set(scheduleRows.filter(row => row.race_seasons?.archived_at).map(row => row.id));
  const activeScheduleRows = scheduleRows.filter(row => !row.race_seasons?.archived_at);
  const activeWeekend = (() => {
    const source = setups[activeTab] || setups.base;
    const hasCurrentWeekend = Boolean(savedMeta.name) || existingSessionCount > 0;
    if (!hasCurrentWeekend || (savedMeta.raceScheduleId && archivedRaceIds.has(savedMeta.raceScheduleId))) return null;

    return {
      raceScheduleId: savedMeta.raceScheduleId,
      trackName: source.trackName || savedMeta.name,
      date: source.raceDate,
      sessions: currentWeekendSessions.map(t => ({
        id: savedMeta.ids[t],
        label: labelForTab(t),
        status: sessionStatus(t),
      })),
    };
  })();

  const sortedScheduleRows = sortScheduleEntriesByDate(activeScheduleRows)
    .filter(row => Boolean(normalizedText(row.track)));
  const automaticRaceNavigation = getRaceRolloverSelection(sortedScheduleRows, scheduleToday);
  const automaticRaceKey = getScheduleRaceKey(automaticRaceNavigation.center);
  const displayedRace = sortedScheduleRows.find(row => getScheduleRaceKey(row) === displayedRaceKey)
    || automaticRaceNavigation.center;
  const displayedRaceNavigation = getRaceScheduleNavigation(sortedScheduleRows, displayedRace);
  const displayedRaceQueryKey = getScheduleRaceKey(displayedRace);
  const displayedRaceDate = displayedRace?.race_date || '';
  const displayedRaceTrack = normalizedText(displayedRace?.track);
  const automaticRaceIndex = sortedScheduleRows.findIndex(row => getScheduleRaceKey(row) === automaticRaceKey);
  const displayedRaceIndex = sortedScheduleRows.findIndex(row => getScheduleRaceKey(row) === displayedRaceQueryKey);
  const canCreateDisplayedRace = displayedRaceIndex >= 0 && (
    automaticRaceIndex < 0 || displayedRaceIndex >= automaticRaceIndex
  );

  useEffect(() => {
    const priorAutomaticKey = previousAutomaticRaceKeyRef.current;
    const displayedStillExists = sortedScheduleRows.some(row => getScheduleRaceKey(row) === displayedRaceKey);
    if (!automaticRaceKey) {
      setDisplayedRaceKey('');
    } else if (!displayedRaceKey || !displayedStillExists || displayedRaceKey === priorAutomaticKey) {
      setDisplayedRaceKey(automaticRaceKey);
    }
    previousAutomaticRaceKeyRef.current = automaticRaceKey;
  }, [automaticRaceKey, displayedRaceKey, sortedScheduleRows]);

  const fetchScheduledRaceSetupGroups = async (race: ScheduleRaceEntry, archived = false) => {
    if (!user) {
      return {
        choice: null,
        rows: [] as RaceWeekendSessionRow[],
        choices: [] as RaceSetupChoice[],
        source: 'none' as const,
        canLinkToSchedule: false,
      };
    }

    // Fetch the immutable group directly plus a bounded venue candidate set.
    // The broad venue token leaves punctuation, suffix, and ±3-day decisions
    // to the one deterministic JavaScript resolver shared by the card/View Data.
    const linkedRequest = race.id
      ? supabase
          .from('race_setups')
          .select(RACE_SETUP_RESOLUTION_COLUMNS)
          .eq('user_id', user.id)
          .eq('race_schedule_id', race.id)
          .limit(20)
      : Promise.resolve({ data: [], error: null });
    const trackToken = raceTrackSearchToken(race.track);
    let trackRequest = supabase
      .from('race_setups')
      .select(RACE_SETUP_RESOLUTION_COLUMNS)
      .eq('user_id', user.id)
      .order('race_date', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(250);
    if (trackToken) trackRequest = trackRequest.ilike('track_name', `%${trackToken}%`);

    const [linkedResult, trackResult] = await Promise.all([linkedRequest, trackRequest]);
    if (linkedResult.error) throw linkedResult.error;
    if (trackResult.error) throw trackResult.error;
    const candidateRows = [...(linkedResult.data || []), ...(trackResult.data || [])]
      .reduce<RaceWeekendSessionRow[]>((rows, row) => {
        const id = normalizedText(row.id);
        return id && rows.some(existing => normalizedText(existing.id) === id) ? rows : [...rows, row];
      }, [])
      .filter(row => archived || !archivedRaceIds.has(normalizedText(row.race_schedule_id)));
    const resolution = resolveRaceSetupForEvent(race, candidateRows);
    return {
      ...resolution,
      rows: resolution.choice?.rows || [],
    };
  };

  useEffect(() => {
    if (!user || !displayedRace || !displayedRaceQueryKey || !displayedRaceDate || !displayedRaceTrack) {
      setQueriedWeekendSessions(null);
      return;
    }

    let cancelled = false;
    setQueriedWeekendSessions(prev => prev?.raceKey === displayedRaceQueryKey ? prev : null);
    (async () => {
      try {
        const result = await fetchScheduledRaceSetupGroups(displayedRace);
        if (!cancelled) {
          setQueriedWeekendSessions({
            raceKey: displayedRaceQueryKey,
            ...result,
          });
        }
      } catch {
        if (!cancelled) setQueriedWeekendSessions({
          raceKey: displayedRaceQueryKey,
          choice: null,
          rows: [],
          choices: [],
          source: 'none',
          canLinkToSchedule: false,
          queryFailed: true,
        });
      }
    })();

    return () => { cancelled = true; };
    // Re-query whenever the home view is re-entered so session changes from
    // Saved Setups, another tab, or a completed save cannot leave stale labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView, displayedRaceDate, displayedRaceQueryKey, displayedRaceTrack, refreshTrigger, user]);

  const defaultWeekendSessions = createNewRaceWeekendSessions(selectedCar)
    .map(session => ({ label: session.label, status: session.status }));
  const activeWeekendMatchesDisplayed = Boolean(
    displayedRace &&
    activeWeekend &&
    (
      savedMeta.raceScheduleId
      ? savedMeta.raceScheduleId === displayedRace.id
      : (
        normalizeRaceDate(activeWeekend.date) === normalizeRaceDate(displayedRace.race_date) &&
        normalizeRaceTrack(activeWeekend.trackName) === normalizeRaceTrack(displayedRace.track)
      )
    )
  );
  const activeStatusBySessionId = new Map(
    (activeWeekendMatchesDisplayed ? activeWeekend?.sessions : [])
      ?.filter(session => Boolean(session.id))
      .map(session => [session.id as string, session.status]) || []
  );
  const queriedRaceIsReady = queriedWeekendSessions?.raceKey === displayedRaceQueryKey && !queriedWeekendSessions.queryFailed;
  const persistedWeekendSessions = queriedRaceIsReady && queriedWeekendSessions.rows.length > 0
    ? resolveSavedRaceWeekendSessions(queriedWeekendSessions.rows)
    : [];
  const displayedRaceFinalDate = displayedRace ? getRaceFinalScheduledDate(displayedRace) : null;
  const displayedRaceIsPast = Boolean(
    displayedRaceFinalDate && displayedRaceFinalDate.getTime() < toLocalDateOnly(scheduleToday).getTime()
  );
  const exactWeekendPreviewSessions = persistedWeekendSessions.map(session => {
    const timingData = session.id
      ? attachTimingDataToSession(session.row?.timing_data, session.id)
      : null;
    const finishingPosition = parsePerformancePosition(timingData?.finishing_position);
    // A valid stored finishing position is authoritative evidence that this
    // exact session completed. Never derive a result from lap times.
    const sessionIsComplete = displayedRaceIsPast || session.status === 'complete' || finishingPosition !== null;
    const result = sessionIsComplete && finishingPosition !== null
      ? formatOrdinalPosition(finishingPosition)
      : undefined;
    return {
      id: session.id || undefined,
      label: session.label,
      status: result
        ? 'complete' as const
        : (session.id && activeStatusBySessionId.get(session.id)) || session.status,
      result,
    };
  });
  const displayedPreviewSessions = exactWeekendPreviewSessions.length > 0
    ? exactWeekendPreviewSessions
    : activeWeekendMatchesDisplayed
      ? activeWeekend?.sessions || []
      : queriedRaceIsReady && canCreateDisplayedRace
        ? defaultWeekendSessions
        : [];
  const currentWeekend = displayedRace
    ? {
        trackName: displayedRace.track || '',
        date: displayedRace.race_date || '',
        sessions: displayedPreviewSessions,
      }
    : activeWeekend;
  const currentWeekendTitle: 'Previous Race Weekend' | 'Current Race Weekend' | 'Next Race Weekend' =
    displayedRaceIndex < automaticRaceIndex
      ? 'Previous Race Weekend'
      : displayedRaceIndex > automaticRaceIndex
        ? 'Next Race Weekend'
        : 'Current Race Weekend';
  const weekendTransitionClass = prefersReducedMotion || !raceSlideDirection
    ? 'translate-x-0 opacity-100'
    : raceSlideDirection === 'left'
      ? '-translate-x-6 opacity-0'
      : 'translate-x-6 opacity-0';
  const upcomingEvents = getUpcomingScheduleEntries(activeScheduleRows, scheduleToday)
    .slice(0, 3)
    .map(r => ({
      id: r.id,
      track: r.track,
      date: r.race_date,
      endDate: r.race_end_date || undefined,
      organization: r.organization || undefined,
    }));
  const nextEvent = upcomingEvents[0] || null;
  const performanceStats = buildPerformanceSummary(scheduleRows, savedSetupsList);

  const openLastSavedSetup = async () => {
    if (!user) {
      setActiveView('saved');
      return;
    }

    const key = lastOpenedSetupKey(user.id);
    const lastId = (() => {
      try { return localStorage.getItem(key); } catch { return null; }
    })();

    if (lastId) {
      try {
        const { data } = await supabase
          .from('race_setups')
          .select('*')
          .eq('user_id', user.id)
          .eq('id', lastId)
          .maybeSingle();
        if (data) {
          await handleLoadSetup(data);
          return;
        }
        const { data: lockState } = await supabase.rpc('get_setup_class_lock_state', { p_setup_id: lastId });
        if ((lockState as any)?.locked) {
          setClassLockNoticeOpen(true);
          return;
        }
        try { localStorage.removeItem(key); } catch {}
      } catch {
        setActiveView('saved');
        return;
      }
    }

    try {
      const { data } = await supabase
        .from('race_setups')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(20);
      const fallback = (data || []).find((row: any) =>
        row.setup_type !== 'base_template' &&
        !String(row.setup_name || '').trim().toUpperCase().startsWith('[BASE TEMPLATE]')
      );
      if (fallback) {
        await handleLoadSetup(fallback);
        return;
      }
    } catch {}

    setActiveView('saved');
  };

  const hydrateRaceSetupChoice = async (choice: RaceSetupChoice): Promise<RaceSetupChoice> => {
    if (!user) return choice;
    const ids = choice.rows.map(row => normalizedText(row.id)).filter(Boolean);
    if (ids.length === 0) return choice;
    const { data, error } = await supabase
      .from('race_setups')
      .select('*')
      .eq('user_id', user.id)
      .in('id', ids);
    if (error) throw error;
    const rowById = new Map((data || []).map(row => [normalizedText(row.id), row]));
    return {
      ...choice,
      rows: choice.rows.map(row => rowById.get(normalizedText(row.id)) || row),
    };
  };

  const linkRaceSetupChoiceToSchedule = async (
    choice: RaceSetupChoice,
    race: ScheduleRaceEntry,
    allowVerifiedRelink = false,
  ) => {
    if (!user || !race.id) return choice;
    const belongsToAnotherSchedule = choice.rows.some(row => {
      const linkedScheduleId = normalizedText(row.race_schedule_id);
      return linkedScheduleId && linkedScheduleId !== race.id;
    });
    if (belongsToAnotherSchedule && !allowVerifiedRelink) {
      throw new Error('This setup is already linked to a different scheduled race.');
    }
    const ids = choice.rows.map(row => normalizedText(row.id)).filter(Boolean);
    if (ids.length === 0) return choice;
    const { data, error } = await supabase
      .from('race_setups')
      .update({ race_schedule_id: race.id })
      .eq('user_id', user.id)
      .in('id', ids)
      .select('*');
    if (error) throw error;
    return {
      ...choice,
      scheduleId: race.id,
      rows: ((data || choice.rows) as RaceWeekendSessionRow[]).map(row => ({
        ...row,
        race_schedule_id: race.id,
      })),
    };
  };

  const loadRaceSetupChoice = async (
    choice: RaceSetupChoice,
    race?: ScheduleRaceEntry,
    linkChoiceToRace = false,
    preferredSessionId?: string,
    verifiedPickerSelection = false,
  ) => {
    setRacePickerBusy(true);
    try {
      let selectedChoice = choice;
      if (linkChoiceToRace && race) {
        selectedChoice = await linkRaceSetupChoiceToSchedule(choice, race, verifiedPickerSelection);
      } else {
        selectedChoice = await hydrateRaceSetupChoice(choice);
      }
      const primary = selectedChoice.rows.find(row => normalizedText(row.id) === normalizedText(preferredSessionId))
        || selectedChoice.rows[0];
      if (!primary) throw new Error('This saved setup no longer contains any sessions.');
      if (race && linkChoiceToRace) {
        setQueriedWeekendSessions({
          raceKey: getScheduleRaceKey(race),
          choice: selectedChoice,
          rows: selectedChoice.rows,
          choices: [selectedChoice],
          source: 'linked',
          canLinkToSchedule: false,
        });
        const mainRow = selectedChoice.rows.find(row => normalizedText(row.setup_type) === 'main');
        const mainId = normalizedText(mainRow?.id);
        const mainTiming = mainRow && mainId
          ? attachTimingDataToSession(mainRow.timing_data, mainId)
          : null;
        if (mainTiming) {
          await syncMainEventResultToSchedule(
            mainRow?.setup_type,
            mainTiming,
            mainRow?.race_schedule_id || race.id,
            {
            onlyIfMissing: true,
            },
          );
        }
      }
      setRaceSetupPicker(null);
      await handleLoadSetup({
        ...primary,
        __groupSetups: selectedChoice.rows,
        __raceScheduleId: selectedChoice.scheduleId || (linkChoiceToRace ? race?.id : primary.race_schedule_id),
      });
      setRefreshTrigger(prev => prev + 1);
    } catch (error: any) {
      const message = error?.message || 'Unable to load this setup.';
      setRaceSetupPicker(prev => prev ? {
        ...prev,
        error: message,
      } : prev);
      setSaveMessage(`Unable to associate this race setup: ${message}`);
      setTimeout(() => setSaveMessage(''), 6000);
    } finally {
      setRacePickerBusy(false);
    }
  };

  const openFallbackSetupPicker = async (race: ScheduleRaceEntry) => {
    if (!user) {
      setRaceSetupPicker({
        race,
        label: 'no saved data for this race, choose setup to load',
        choices: [],
        linkChoiceToRace: true,
      });
      return;
    }
    const { data, error } = await supabase
      .from('race_setups')
      .select('*')
      .eq('user_id', user.id)
      .order('race_date', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(250);
    if (error) throw error;
    setRaceSetupPicker({
      race,
      label: 'no saved data for this race, choose setup to load',
      choices: buildRaceSetupChoices((data || []) as RaceWeekendSessionRow[]),
      linkChoiceToRace: true,
    });
  };

  const initializeScheduledRaceWeekend = (race: ScheduleRaceEntry) => {
    const track = (race?.track || '').trim();
    const raceDate = race?.race_date || '';
    const prefilled = emptyAllSetups();
    DEFAULT_SESSION_SLOTS.forEach(t => {
      prefilled[t] = {
        ...prefilled[t],
        trackName: track,
        raceDate,
        raceClass: selectedCar,
      };
    });
    setSetups(prefilled);
    setSavedMeta({ name: undefined, ids: {}, raceScheduleId: normalizedText(race.id) || undefined });
    setTimingDataBySessionId({});
    setSessionLabels({});
    setSessionOrders({});
    setDeletedSessionSlots({});
    setAddedSessionSlots({});
    setActiveTab('base');
    setActiveView('setup');
  };

  const openArchivedRace = async (race: ScheduleRaceEntry) => {
    const resolution = await fetchScheduledRaceSetupGroups(race, true);
    if (!resolution.choice || !['linked', 'exact-date-track'].includes(resolution.source)) {
      throw new Error('No saved setup or timing results are linked to this race.');
    }
    const choice = await hydrateRaceSetupChoice(resolution.choice);
    const setup = choice.rows.find(row => row.setup_type === 'main') || choice.rows[0];
    if (!setup) throw new Error('This race no longer has any saved sessions.');
    await handleLoadSetup({ ...setup, __groupSetups: choice.rows });
  };

  const openScheduledRaceWeekend = async (
    race?: ScheduleRaceEntry | null,
    allowCreate = false,
  ) => {
    const track = normalizedText(race?.track);
    const raceDate = normalizedText(race?.race_date);
    if (!race || !track || !raceDate) {
      setActiveView('schedule');
      return;
    }

    try {
      if (user) {
        const raceKey = getScheduleRaceKey(race);
        const cachedResult = queriedWeekendSessions?.raceKey === raceKey && !queriedWeekendSessions.queryFailed
          ? queriedWeekendSessions
          : null;
        const result = cachedResult || await fetchScheduledRaceSetupGroups(race);
        if (result.choice) {
          const preferredSessionId = savedMeta.ids[activeTab];
          await loadRaceSetupChoice(
            result.choice,
            race,
            result.canLinkToSchedule,
            preferredSessionId,
          );
          return;
        }
      }

      const activeSession = ALL_SLOTS.find(t =>
        isDisplayableSession(t) &&
        savedMeta.raceScheduleId === race.id &&
        normalizeRaceDate(setups[t]?.raceDate) === normalizeRaceDate(race.race_date) &&
        normalizeRaceTrack(setups[t]?.trackName) === normalizeRaceTrack(race.track)
      );
      if (activeSession) {
        setActiveTab(activeSession);
        setActiveView('setup');
        return;
      }

      if (allowCreate) {
        initializeScheduledRaceWeekend(race);
        return;
      }

      await openFallbackSetupPicker(race);
    } catch (error: any) {
      setSaveMessage('Unable to check saved data for this race: ' + (error?.message || 'Please try again.'));
      setTimeout(() => setSaveMessage(''), 6000);
    }
  };

  const browseToRace = (race: ScheduleRaceEntry | null, direction: 'backward' | 'forward') => {
    if (!race || raceIsAnimating) return;
    const key = getScheduleRaceKey(race);
    if (!key) return;
    if (prefersReducedMotion) {
      setDisplayedRaceKey(key);
      return;
    }
    const exitDirection = direction === 'forward' ? 'left' : 'right';
    setRaceSlideDirection(exitDirection);
    setRaceIsAnimating(true);
    setTimeout(() => {
      setDisplayedRaceKey(key);
      setRaceSlideDirection(exitDirection === 'left' ? 'right' : 'left');
      requestAnimationFrame(() => {
        setRaceSlideDirection(null);
        setTimeout(() => setRaceIsAnimating(false), 200);
      });
    }, 160);
  };

  const handleHomeAction = async (action: HomeAction) => {
    if (action === 'new-setup') {
      handleNewSetupClick();
      return;
    }

    if (action === 'previous-race') {
      browseToRace(displayedRaceNavigation.previous, 'backward');
      return;
    }

    if (action === 'view-race-data') {
      if (displayedRace) {
        await openScheduledRaceWeekend(displayedRace, canCreateDisplayedRace);
      } else {
        await openLastSavedSetup();
      }
      return;
    }

    if (action === 'next-race') {
      browseToRace(displayedRaceNavigation.next, 'forward');
      return;
    }

    if (action === 'saved' || action === 'library') {
      if (action === 'saved') {
        await openLastSavedSetup();
        return;
      }
      setActiveView('saved');
      return;
    }

    if (action === 'schedule' || action === 'todo' || action === 'parts') {
      setActiveView(action);
    }
  };

  // Diff highlighting compares against the immediately previous real session.
  const activeSessionIndex = orderedSessions.indexOf(activeTab);
  const previousSessionForDiff = activeSessionIndex > 0 ? orderedSessions[activeSessionIndex - 1] : undefined;
  const previousSetupForDiff = previousSessionForDiff ? setups[previousSessionForDiff] : undefined;
  const baseSetupForDiff =
    previousSetupForDiff && sessionHasSpecificData(previousSetupForDiff)
      ? previousSetupForDiff
      : undefined;
  const baseLabelForDiff = previousSessionForDiff ? labelForTab(previousSessionForDiff) : 'previous session';

  return (
    <div className="min-h-screen bg-[#F5F5F7]">
      {/* Sub Navigation — stacked: row 1 = views, row 2 = setup type (only on setup view) */}
      <nav className={`bg-white border-b border-[#E5E7EB] sticky top-16 z-40 ${activeView === 'home' ? 'hidden' : ''}`} aria-label="Dashboard navigation">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
          {/* Row 1: View tabs */}
          <div className="flex gap-0.5 sm:gap-1 py-2 flex-wrap" role="tablist" aria-label="View selection">
            <button
              role="tab"
              aria-selected={activeView === 'setup'}
              onClick={handleNewSetupClick}
              className={`px-2 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8] ${
                activeView === 'setup' ? 'bg-[#00A8E8] text-white' : 'text-[#6B7280] hover:text-[#1A1B23] hover:bg-[#F5F5F7]'
              }`}
              title="Start a new setup (prompts to save current)"
            >
              <span className="inline-flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                New Setup
              </span>
            </button>
            {/* Saved Setups and Create Base Setup moved to the main hamburger menu */}

            <button
              role="tab"
              aria-selected={activeView === 'compare'}
              onClick={() => setActiveView('compare')}
              className={`px-2 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-1 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] ${
                activeView === 'compare' ? 'bg-[#00A8E8] text-white' : 'text-[#6B7280] hover:text-[#1A1B23] hover:bg-[#F5F5F7]'
              }`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="hidden sm:block">
                <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
              </svg>
              Compare
            </button>
          </div>

          {/* Row 2: Hot Laps / Heat / Main — only when on setup view */}
          {activeView === 'setup' && tabs.length > 0 && (
            <div className="flex gap-0.5 sm:gap-1 pb-2 border-t border-[#F0F0F2] pt-2" role="tablist" aria-label="Setup type selection">
              {tabs.map(tab => (
                <button
                  key={tab.key}
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  onClick={() => switchTab(tab.key)}
                  className={`px-2 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all flex items-center gap-1 sm:gap-2 focus:outline-none focus:ring-2 focus:ring-[#00A8E8] whitespace-nowrap ${
                    activeTab === tab.key
                      ? 'bg-[#F5F5F7] text-[#1A1B23] shadow-sm border border-[#E5E7EB]'
                      : 'text-[#6B7280] hover:text-[#1A1B23] hover:bg-[#F5F5F7]'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold flex-shrink-0 ${
                    activeTab === tab.key ? 'bg-[#00A8E8] text-white' : 'bg-[#E5E7EB] text-[#9CA3AF]'
                  }`} aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span className="sm:inline">{labelForTab(tab.key)}</span>
                </button>
              ))}
              {/* [+] Add session — lives in the horizontal selector only.
                  Hidden/disabled once the race day has the maximum 6 sessions. */}
              {canAddSession ? (
                <button
                  onClick={openAddSession}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-dashed border-[#9CA3AF] text-[#6B7280] hover:text-[#00A8E8] hover:border-[#00A8E8] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8] flex-shrink-0"
                  aria-label="Add session"
                  title="Add session"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
              ) : (
                <span className="inline-flex items-center px-2.5 text-[10px] text-[#9CA3AF] whitespace-nowrap" role="note">
                  Maximum of 6 sessions reached for this race day.
                </span>
              )}


            </div>
          )}
        </div>
      </nav>

      <div id="view-panel" role="tabpanel" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        {(setupsUnavailable || scheduleUnavailable) && (
          <p role="alert" className="mb-3 text-sm">
            {setupsUnavailable && scheduleUnavailable ? 'Saved setups and race schedule are temporarily unavailable. '
              : setupsUnavailable ? 'Saved setups are temporarily unavailable. ' : 'Race schedule is temporarily unavailable. '}
            <button type="button" className="underline" onClick={() => {
              if (setupsUnavailable) retrySetupRead.current();
              if (scheduleUnavailable) void scheduleRead.current();
            }}>Try again</button>
          </p>
        )}
        <RookieHouseAdPage user={user} view={activeView}>
        {activeView === 'home' ? (
          <HomeLanding
            selectedCar={selectedCar}
            carNumber={carNumber}
            nextEvent={nextEvent}
            currentWeekend={currentWeekend}
            currentWeekendTitle={currentWeekendTitle}
            hasPreviousRace={Boolean(displayedRaceNavigation.previous)}
            hasNextRace={Boolean(displayedRaceNavigation.next)}
            weekendTransitionClass={weekendTransitionClass}
            performanceStats={performanceStats}
            upcomingEvents={upcomingEvents}
            actionGridSlot={<TrackTraceEntry userId={user?.id ?? null} variant="landing" />}
            onChangeClass={onChangeClass}
            onAction={handleHomeAction}
          />
        ) : activeView === 'compare' ? (
          <SetupComparison user={user} onSignInClick={onSignInClick} />
        ) : activeView === 'saved' ? (
          <div className="space-y-6">
            <SavedSetups
              user={user}
              onLoad={handleLoadSetup}
              onLoadBaseSetup={(setup) => {
                setBaseTemplateToEdit(setup);
                setActiveView('create-base');
              }}
              onDataChanged={() => setRefreshTrigger(prev => prev + 1)}
              refreshTrigger={refreshTrigger}
              activeClass={selectedCar}
              classLocksEnabled={classLocksEnabled}
              onUpgrade={onUpgrade}
            />
          </div>
        ) : activeView === 'todo' ? (
          <TodoList scheduleRaces={activeScheduleRows} scheduleLoading={scheduleLoading} variant="page" />
        ) : activeView === 'parts' ? (
          <PartsReference user={user} onSignInClick={onSignInClick} />
        ) : activeView === 'schedule' ? (
          <RaceSchedule user={user} activeCarClass={selectedCar} onSignInClick={onSignInClick}
            onScheduleChanged={loadScheduleRows} onOpenArchivedRace={openArchivedRace} />
        ) : activeView === 'create-base' ? (
          <CreateBaseSetupView
            user={user}
            selectedCar={selectedCar}
            onSignInClick={onSignInClick}
            customFields={customFields}
            onCustomFieldsChange={setCustomFields}
            onTemplatesChange={() => setBaseTemplateRefresh(prev => prev + 1)}
            initialTemplate={baseTemplateToEdit}
          />
        ) : setupPolicies2027 && !!accessSetupId && (serverSetupAccess?.id !== accessSetupId || !serverSetupAccess.readable) ? (
          <p role="status" className="rounded-xl border bg-slate-50 p-6">{serverSetupAccess?.reason === 'archived' ? 'This setup is archived. Upgrade to Pro or Factory to view its saved contents.' : 'Checking access to this saved setup…'}</p>
        ) : (



          <div
            ref={contentRef}
            className={`transition-all duration-300 ease-out ${getAnimationClass()}`}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <div className="relative inline-flex items-center gap-2">
                    <h2 className="text-2xl font-bold text-[#1A1B23]">
                      {fullLabelForTab(activeTab)}
                    </h2>
                    {/* Pencil/edit control for the ACTIVE session */}
                    <button
                      onClick={() => setSessionMenuOpen(o => !o)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:text-[#00A8E8] hover:border-[#00A8E8]/40 px-2 py-1 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                      aria-haspopup="menu"
                      aria-expanded={sessionMenuOpen}
                      aria-label={`Edit ${labelForTab(activeTab)} session`}
                      title="Edit session"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                      Edit
                    </button>
                    {sessionMenuOpen && (
                      <div className="absolute left-0 top-full mt-1 z-40 w-48 bg-white border border-[#E5E7EB] rounded-lg shadow-xl py-1" role="menu">
                        <button onClick={openRenameSession} className="w-full text-left px-3 py-2 text-sm text-[#1A1B23] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:bg-[#F5F5F7]" role="menuitem">
                          Rename Session
                        </button>
                        <button onClick={openDeleteSession} className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors focus:outline-none focus:bg-red-50" role="menuitem">
                          Delete Session
                        </button>
                        <button onClick={() => setSessionMenuOpen(false)} className="w-full text-left px-3 py-2 text-sm text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:bg-[#F5F5F7]" role="menuitem">
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-[#6B7280] text-sm mt-1">
                    {activeTab === 'base' && 'Your starting hot laps / practice setup'}
                    {activeTab === 'heat' && 'Adjustments made for heat races'}
                    {activeTab === 'main' && 'Final setup for the main event feature'}
                  </p>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className="inline-flex items-center bg-[#F5F5F7] text-[#4B5563] px-2.5 py-1 rounded-full text-xs font-semibold border border-[#E5E7EB]">
                      Class: {setupClassLabel(currentSetup.raceClass || selectedCar)}
                    </span>
                    <button
                      onClick={onChangeClass}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white text-[#374151] hover:text-[#00A8E8] hover:border-[#00A8E8]/40 px-2 py-1 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                      aria-label="Edit vehicle class"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                      Change Class
                    </button>
                  </div>
                  {savedMeta.name && (
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 bg-[#00A8E8]/10 text-[#00A8E8] px-2.5 py-1 rounded-full text-xs font-semibold border border-[#00A8E8]/20">
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" />
                        </svg>
                        {savedMeta.name}
                      </span>
                      <span className="text-[10px] text-[#9CA3AF]">
                        Saving applies to all 3 tabs
                      </span>
                      {lastAutoSave && (
                        <span className="text-[10px] text-[#9CA3AF]">
                          Auto-saved {lastAutoSave.toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-[#9CA3AF] sm:hidden flex items-center gap-1" aria-hidden="true">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                    Swipe to switch
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </span>

                  {(activeTab === 'heat' || activeTab === 'main') && (
                    <button
                      onClick={handleCopyLastSetup}
                      className="bg-[#00A8E8]/10 hover:bg-[#00A8E8]/20 text-[#00A8E8] px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 border border-[#00A8E8]/20 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      Copy {labelForTab(activeTab === 'heat' ? 'base' : 'heat')}
                    </button>
                  )}

                  <button
                    onClick={handleShareCurrent}
                    disabled={saving}
                    className="bg-[#F9FAFB] hover:bg-[#00A8E8]/10 text-[#6B7280] hover:text-[#00A8E8] px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 border border-[#E5E7EB] hover:border-[#00A8E8]/20 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                    aria-label="Share this setup"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                    Share
                  </button>

                  {activeTab === 'base' && user && savedSetupsList.length > 0 && (
                    <button
                      onClick={() => setShowCopyFromPast(!showCopyFromPast)}
                      aria-expanded={showCopyFromPast}
                      className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 border focus:outline-none focus:ring-2 focus:ring-[#00A8E8] ${
                        showCopyFromPast 
                          ? 'bg-[#00A8E8]/10 text-[#00A8E8] border-[#00A8E8]/30' 
                          : 'bg-[#F9FAFB] text-[#6B7280] border-[#E5E7EB] hover:text-[#1A1B23] hover:border-[#00A8E8]/30'
                      }`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
                      </svg>
                      <span className="hidden sm:inline">Copy From Past Session</span>
                      <span className="sm:hidden">Past</span>
                    </button>
                  )}
                  <button
                    onClick={handleClearSetup}
                    className="text-[#9CA3AF] hover:text-red-500 text-sm font-medium transition-colors flex items-center gap-1 px-2 py-2 rounded focus:outline-none focus:ring-2 focus:ring-red-500"
                    aria-label={`Clear ${labelForTab(activeTab)} tab`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                    Clear Tab
                  </button>
                </div>
              </div>

              {currentClassSaveRestricted && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm font-medium" role="status">
                  Changes for this class cannot be saved on your current plan. You can continue viewing and editing the setup.
                </div>
              )}

              <ActiveOnlyLapsSessionLinkSlot
                enabled={onlyLapsLinkingEnabled}
                activeSessionSlot={activeTab}
                sessionIds={savedMeta.ids}
              />
              {trackTraceEnabled && <TrackTraceSessionLink key={'track-trace-' + user?.id + ':' + selectedSessionId + ':' + membershipRevision} userId={user?.id ?? null} setupId={selectedSessionId} />}

              {resumedBanner && (
                <div className="bg-gradient-to-r from-[#00A8E8]/10 to-[#00A8E8]/5 border border-[#00A8E8]/30 rounded-xl px-4 py-3 flex items-center gap-3 flex-wrap" role="status" aria-live="polite">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#00A8E8]/15 text-[#00A8E8] flex-shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
                    </svg>
                  </span>
                  <div className="flex-1 min-w-[180px]">
                    <div className="text-sm font-semibold text-[#1A1B23]">
                      Resumed: <span className="text-[#00A8E8]">{resumedBanner}</span>
                    </div>
                    <div className="text-xs text-[#6B7280]">Picked up where you left off across all 3 tabs.</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => { setResumedBanner(null); setActiveView('saved'); }}
                      className="bg-white hover:bg-[#00A8E8]/10 text-[#00A8E8] px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#00A8E8]/30 transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                    >
                      Open different setup
                    </button>
                    <button
                      onClick={() => setResumedBanner(null)}
                      className="text-[#9CA3AF] hover:text-[#1A1B23] p-1 rounded focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                      aria-label="Dismiss resumed banner"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}


              {showCopyFromPast && activeTab === 'base' && (
                <section className="bg-white rounded-2xl border border-[#00A8E8]/20 p-4 shadow-sm" aria-label="Copy from past session">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-[#1A1B23] flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
                      </svg>
                      Copy Chassis Values From Past Session
                    </h3>
                    <button onClick={() => setShowCopyFromPast(false)} className="text-[#9CA3AF] hover:text-[#1A1B23] transition-colors p-1 rounded focus:outline-none focus:ring-2 focus:ring-[#00A8E8]" aria-label="Close past sessions panel">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>


                  <ul className="space-y-2 max-h-[200px] overflow-y-auto" aria-label="Past setups to copy from">
                    {savedSetupsList.map(setup => canAccessSetupClass(setup.race_class) && areSetupSheetsCompatible(setup.race_class, currentSetup.raceClass || selectedCar) ? (
                      <li key={setup.id}>
                        <button
                          onClick={() => handleCopyFromPastSetup(setup)}
                          className="w-full flex items-center justify-between bg-[#F9FAFB] rounded-lg px-4 py-2.5 hover:bg-[#00A8E8]/5 hover:border-[#00A8E8]/20 transition-colors text-left border border-[#E5E7EB] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                        >
                          <div>
                            <span className="font-semibold text-sm text-[#1A1B23]">{setup.setup_name || setup.track_name || 'Untitled'}</span>
                            <div className="flex items-center gap-2 text-xs text-[#9CA3AF] mt-0.5">
                              <span className={`font-medium px-1.5 py-0.5 rounded ${setup.setup_type === 'main' ? 'bg-[#00A8E8]/10 text-[#00A8E8]' : setup.setup_type === 'heat' ? 'bg-amber-100 text-amber-700' : 'bg-[#F0F0F2] text-[#6B7280]'}`}>
                                {setup.setup_type === 'main' ? 'Main' : setup.setup_type === 'heat' ? 'Heat' : 'Hot Laps'}
                              </span>
                              <span>{setup.race_date}</span>
                              <span>{setup.track_condition}</span>
                            </div>
                          </div>
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                          </svg>
                        </button>
                      </li>
                    ) : null)}
                  </ul>
                </section>
              )}

              {activeTab === 'base' && user && (
                <BaseTemplatePicker
                  raceClass={currentSetup.raceClass || selectedCar}
                  user={user}
                  refreshKey={baseTemplateRefresh}
                  onApply={handleApplyBaseTemplate}
                />
              )}

              {baseTemplateMessage && activeTab === 'base' && (
                <div className="bg-green-50 border border-green-200 text-green-800 rounded-lg px-4 py-2.5 text-sm font-medium flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {baseTemplateMessage}
                </div>
              )}

              {sportsmanReadOnly && <p role="status" className="rounded-xl bg-blue-50 border p-3 text-sm">Read-only setup{serverSetupAccess?.reason ? ': ' + serverSetupAccess.reason.replace(/_/g, ' ') : ''}. All available saved values, notes and session results remain viewable.</p>}
              <fieldset disabled={sportsmanReadOnly || currentClassSaveRestricted} className="min-w-0 space-y-6" aria-label="Saved setup information">
              <TrackInfoSection
                trackName={currentSetup.trackName}
                raceDate={currentSetup.raceDate}
                raceClass={currentSetup.raceClass}
                trackCondition={currentSetup.trackCondition}
                trackShape={currentSetup.trackShape}
                trackLength={currentSetup.trackLength}
                temperature={currentSetup.temperature}
                humidity={currentSetup.humidity}
                windSpeed={currentSetup.windSpeed}
                windDirection={currentSetup.windDirection}
                onChange={handleSharedChange}
              />

              {trackCategory === 'road_course' ? <RoadCourseTrack data={currentSetup} onChange={handleChange} /> : trackCategory === 'pavement_oval' ? <PavementOvalTrack
                entryHandling={currentSetup.entry_handling}
                midHandling={currentSetup.mid_handling}
                exitHandling={currentSetup.exit_handling}
                onEntryChange={(v) => handleChange('entry_handling', v)}
                onMidChange={(v) => handleChange('mid_handling', v)}
                onExitChange={(v) => handleChange('exit_handling', v)}
              /> : <DirtOvalTrack
                entryHandling={currentSetup.entry_handling}
                midHandling={currentSetup.mid_handling}
                exitHandling={currentSetup.exit_handling}
                onEntryChange={(v) => handleChange('entry_handling', v)}
                onMidChange={(v) => handleChange('mid_handling', v)}
                onExitChange={(v) => handleChange('exit_handling', v)}
              />}

              {(currentSetup.raceClass || selectedCar) === CUSTOM_CAR ? <CustomCarSetupForm data={currentSetup} onChange={handleChange} /> : (
              <ChassisSetupForm
                data={currentSetup}
                customFields={customFields}
                onChange={handleChange}
                raceClass={currentSetup.raceClass || selectedCar}
                activeTab={activeTab}
                baseSetup={baseSetupForDiff}
                baseLabel={baseLabelForDiff}
              />)}

              {(currentSetup.raceClass || selectedCar) !== CUSTOM_CAR && (<CustomFieldManager
                fields={customFields}
                onAdd={(f) => setCustomFields(prev => [...prev, f])}
                onRemove={(id) => setCustomFields(prev => prev.filter(f => f.id !== id))}
                isOpen={customFieldsOpen}
                onToggle={() => setCustomFieldsOpen(!customFieldsOpen)}
              />)}

              <ScanTimingScreen
                key={savedMeta.ids[activeTab] || activeTab}
                user={user}
                currentSetupName={savedMeta.name}
                currentSetupId={savedMeta.ids[activeTab]}
                currentSetupType={activeTab}
                onSignInClick={onSignInClick}
                onPickerOpening={saveCurrentRoute}
                onSaved={handleTimingDataSaved}
              />

              </fieldset>
              <TimingDataDisplay
                timingData={selectedSessionId ? timingDataBySessionId[selectedSessionId] ?? null : null}
                setupType={activeTab}
              />


              <fieldset disabled={sportsmanReadOnly || currentClassSaveRestricted} className="min-w-0" aria-label="Setup Assist">
              <HandlingFeedback
                entryHandling={currentSetup.entry_handling}
                midHandling={currentSetup.mid_handling}
                exitHandling={currentSetup.exit_handling}
                setupData={currentSetup}
                customFields={customFields}
                raceClass={currentSetup.raceClass || selectedCar}
                user={user}
                raceWeekendKey={savedMeta.name || undefined}
                onlyfastSessionId={selectedSessionId}
                onlyLapsTelemetryEnabled={onlyLapsLinkingEnabled}
                trackTraceTelemetryEnabled={trackTraceEnabled}
              />
              </fieldset>


            </div>
          </div>
        )}
        </RookieHouseAdPage>
      </div>

      {activeView === 'setup' && (
        <div className="fixed left-0 right-0 bg-white border-t border-[#E5E7EB] shadow-lg z-50"
          style={{ bottom: 'var(--house-banner-space, 0px)', paddingBottom: 'max(0px, calc(env(safe-area-inset-bottom) - var(--house-banner-space, 0px)))' }}
          role="region" aria-label="Save setup">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 flex-wrap" aria-live="polite">
              {saveMessage && (
                <div className={`text-sm font-medium ${saveMessage.includes('Error') ? 'text-red-600' : saveMessage.includes('Offline') ? 'text-amber-600' : 'text-green-700'}`} role={saveMessage.includes('Error') ? 'alert' : 'status'}>
                  {/upgrade|require.*(?:Pro|Teams)/i.test(saveMessage) ? <LockedFeatureNotice message={saveMessage} onDismiss={() => setSaveMessage('')} /> : saveMessage}
                </div>
              )}
              {pendingCount > 0 && (
                <span className="inline-flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-1 rounded-full text-xs font-semibold">
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                  </svg>
                  {pendingCount} change{pendingCount === 1 ? '' : 's'} waiting to sync
                  <button
                    onClick={() => drainQueue()}
                    disabled={draining}
                    className="ml-1 text-amber-700 hover:text-amber-900 underline disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-500 rounded px-1"
                  >
                    {draining ? 'Syncing…' : 'Retry'}
                  </button>
                </span>
              )}
              {pendingCount > 0 && syncError && syncError.ownerId === user?.id && (
                <span className="text-sm font-medium text-red-600" role="alert">{syncError.message} Your change is still saved on this device.</span>
              )}
              {!user && (
                <span className="text-sm text-[#9CA3AF]">
                  <button onClick={onSignInClick} className="text-[#00A8E8] hover:underline focus:outline-none focus:ring-2 focus:ring-[#00A8E8] rounded px-1">Sign in</button> to save setups
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#9CA3AF] hidden sm:block">
                {savedMeta.name ? `Auto-saves every 5 min · All sessions` : `Saves every session as one race day`}
              </span>

              <button
                onClick={handleSaveClick}
                disabled={saving || sportsmanReadOnly}
                className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-6 py-2.5 rounded-lg font-semibold transition-colors disabled:opacity-50 flex items-center gap-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
                aria-busy={saving}
              >
                {saving ? (
                  <>
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Saving...
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" />
                    </svg>
                    {savedMeta.name ? 'Save / Rename' : 'Save Setup'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <SaveSetupModal
        isOpen={saveModalOpen}
        onClose={handleSaveModalClose}
        onSave={handleSaveModalSubmit}
        defaultName={defaultSaveName()}
        currentSavedName={savedMeta.name}
        saving={saving}
      />

      {/* New Setup confirmation prompt */}
      {newSetupPromptOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-labelledby="new-setup-title">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <h2 id="new-setup-title" className="text-xl font-bold text-[#1A1B23] flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#00A8E8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Start a New Setup?
            </h2>
            <p className="text-sm text-[#6B7280] mt-2">
              {savedMeta.name
                ? <>You have unsaved changes to <span className="font-semibold text-[#1A1B23]">"{savedMeta.name}"</span>. Would you like to save before starting fresh?</>
                : <>This will clear the Hot Laps, Heat, and Main tabs. Save your current work first?</>}
            </p>

            <div className="flex items-center justify-end gap-2 mt-5 flex-wrap">
              <button
                onClick={() => setNewSetupPromptOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              >
                Cancel
              </button>
              <button
                onClick={handleNewSetupDiscard}
                className="px-4 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 border border-red-200 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                Discard &amp; Start New
              </button>
              <button
                onClick={handleNewSetupSaveFirst}
                className="bg-[#00A8E8] hover:bg-[#0090c7] text-white px-5 py-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2"
              >
                Save &amp; Start New
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RENAME SESSION MODAL */}
      {renameOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Rename Session">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h4 className="text-lg font-bold text-[#1A1B23] mb-1">Rename Session</h4>
            <p className="text-xs text-[#6B7280] mb-3">This only changes the session label. Your setup data stays intact.</p>
            <input
              type="text"
              value={renameValue}
              autoFocus
              onChange={(e) => { setRenameValue(e.target.value); setRenameError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') submitRenameSession(); if (e.key === 'Escape') setRenameOpen(false); }}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-lg text-sm text-[#1A1B23] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8]"
              placeholder="Session name"
              aria-label="New session name"
            />
            {renameError && <div className="text-xs text-red-600 mt-2" role="alert">{renameError}</div>}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setRenameOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Cancel</button>
              <button onClick={submitRenameSession} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#00A8E8] hover:bg-[#0090c7] text-white transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE SESSION MODAL */}
      {deleteOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Delete Session">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h4 className="text-lg font-bold text-[#1A1B23] mb-2">Delete Session</h4>
            <p className="text-sm text-[#374151]">
              Delete this session? This will remove only this session's setup data. The race day will remain saved.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setDeleteOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Cancel</button>
              <button onClick={submitDeleteSession} disabled={deleteBusy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-red-500">
                {deleteBusy ? 'Deleting...' : 'Delete Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD SESSION MODAL */}
      {addSessionOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Add Session">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h4 className="text-lg font-bold text-[#1A1B23] mb-1">Add Session</h4>
            <p className="text-xs text-[#6B7280] mb-3">A new blank session sharing this race day's track, date and class.</p>
            <input
              type="text"
              value={addSessionValue}
              autoFocus
              onChange={(e) => { setAddSessionValue(e.target.value); setAddSessionError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') submitAddSession(); if (e.key === 'Escape') setAddSessionOpen(false); }}
              className="w-full px-3 py-2 border border-[#D1D5DB] rounded-lg text-sm text-[#1A1B23] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:border-[#00A8E8]"
              placeholder="e.g. B Main"
              aria-label="New session name"
            />
            {addSessionError && <div className="text-xs text-red-600 mt-2" role="alert">{addSessionError}</div>}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setAddSessionOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Cancel</button>
              <button onClick={submitAddSession} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#00A8E8] hover:bg-[#0090c7] text-white transition-colors focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Add</button>
            </div>
          </div>
        </div>
      )}

      {raceSetupPicker && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-labelledby="race-setup-picker-title">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <h3 id="race-setup-picker-title" className="text-lg font-bold text-[#1A1B23]">Choose Setup</h3>
            <p className="mt-1 text-sm text-[#6B7280]">{raceSetupPicker.label}</p>
            <p className="mt-1 text-xs font-semibold text-[#00A8E8]">
              {normalizedText(raceSetupPicker.race.track)} · {normalizedText(raceSetupPicker.race.race_date)}
            </p>
            {raceSetupPicker.error && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                {raceSetupPicker.error}
              </div>
            )}
            {raceSetupPicker.choices.length > 0 ? (
              <ul className="mt-4 max-h-[360px] space-y-2 overflow-y-auto" aria-label="Saved setup choices">
                {raceSetupPicker.choices.map(choice => {
                  const labels = resolveSavedRaceWeekendSessions(choice.rows).map(session => session.label);
                  return (
                    <li key={choice.key}>
                      <button
                        type="button"
                        disabled={racePickerBusy}
                        onClick={() => loadRaceSetupChoice(
                          choice,
                          raceSetupPicker.race,
                          raceSetupPicker.linkChoiceToRace,
                          undefined,
                          true,
                        )}
                        className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-left transition-colors hover:border-[#00A8E8]/40 hover:bg-[#00A8E8]/5 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
                      >
                        <div className="font-semibold text-[#1A1B23]">{choice.title.replace(/^\[BASE TEMPLATE\]\s*/i, '')}</div>
                        <div className="mt-0.5 text-xs text-[#6B7280]">
                          {[choice.trackName, choice.raceDate].filter(Boolean).join(' · ') || 'Saved setup'}
                        </div>
                        {labels.length > 0 && (
                          <div className="mt-1 text-xs font-medium text-[#00A8E8]">{labels.join(' · ')}</div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-5 text-center text-sm text-[#6B7280]">
                {user ? 'No saved setups are available to choose from.' : 'Sign in to view your saved setups.'}
              </div>
            )}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={racePickerBusy}
                onClick={() => setRaceSetupPicker(null)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#00A8E8]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}


      <ShareSetupModal
        isOpen={shareModalSetup !== null}
        onClose={() => setShareModalSetup(null)}
        setup={shareModalSetup}
        user={user}
      />

      <ViewSharedSetupModal
        isOpen={viewSharedOpen}
        onClose={() => setViewSharedOpen(false)}
        user={user}
        onUpgrade={onUpgrade}
      />

      {classLockNoticeOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="class-lock-title">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="class-lock-title" className="text-lg font-bold text-[#1A1B23]">This setup belongs to another class</h2>
            <p className="mt-2 text-sm leading-6 text-[#6B7280]">Switch back to that class to use this setup, or upgrade to Teams to unlock setups across all classes.</p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button onClick={() => setClassLockNoticeOpen(false)} className="rounded-lg px-4 py-2 text-sm font-medium text-[#6B7280] hover:bg-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#00A8E8]">Close</button>
              {<button onClick={onUpgrade} className="rounded-lg bg-[#00A8E8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0090c7] focus:outline-none focus:ring-2 focus:ring-[#00A8E8] focus:ring-offset-2">Upgrade to Teams</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SetupDashboard;
