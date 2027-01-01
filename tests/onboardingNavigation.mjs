// Mounted React integration checks of the actual navigation/components.
// Use the installed test renderer or an explicit external React 18 renderer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
import * as configs from '../src/lib/classConfigs.ts';
import * as classIcons from '../src/lib/classIcons.ts';
import * as library from '../src/lib/setupLibrary.ts';
import * as access from '../src/lib/setupLibraryAccess.ts';
import * as custom from '../src/lib/customCar.ts';
import * as pavementValues from '../src/lib/pavementSetupValues.ts';
import { buildBetaAccessSnapshot, CLOSED_BETA_ACCESS, setCachedBetaAccess, clearCachedBetaAccess } from '../src/lib/betaFeatures.ts';
import { componentFunction } from './setupLibraryHarness.ts';
import { resolveAuthUiTransition } from '../src/lib/authUiTransition.ts';
import * as startupRecovery from '../src/lib/startupRecovery.ts';

const qaRequire = createRequire(process.env.REACT_TEST_RENDERER_MODULE || import.meta.url);
const React = qaRequire('react');
const { create, act } = qaRequire(process.env.REACT_TEST_RENDERER_MODULE || 'react-test-renderer');
const empty = () => null;
const wrapper = ({ children }) => children;
const icon = props => React.createElement('span', props);
const noHouseAds = Object.freeze({ bannerUser: null, interstitialUser: null });
const text = node => typeof node === 'string' ? node : (node.children || []).map(text).join('');
const experiment = buildBetaAccessSnapshot({ user_id: 'test-id', is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]);
let fixture;
function compile(file, modules = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').replaceAll('import.meta.env', '({})');
  const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText;
  const output = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (name.endsWith('.css')) return {};
    if (name === './OnboardingVisual') return { __esModule: true, default: compile('components/OnboardingVisual.tsx') };
    if (name === 'react') return React;
    if (name === '@/contexts/NativeUpgradeContext') return { NativeUpgradeContext: React.createContext(null) };
    if (name === '@/hooks/useMembershipRevision') return { useMembershipRevision: () => {} };
    if (name === '@/lib/nativeAds') return { nativeAds: {
      suspend: () => () => {}, subscribeHouseAds: () => () => {}, getHouseAds: () => noHouseAds,
    } };
    if (name === '@/lib/ads') return { shouldShowAds: () => false };
    if (name === './HouseAdPlacement') return { HouseBottomBanner: empty, HouseInterstitialDialog: wrapper };
    if (name === './RookieAdSlot') return { __esModule: true, default: empty };
    if (name === '@/lib/startupRecovery') return startupRecovery;
    if (name.startsWith('react/')) return qaRequire(name);
    if (name === './MembershipPlanCard') return { __esModule: true, default: compile('components/MembershipPlanCard.tsx') };
    if (name === 'lucide-react') return new Proxy({}, { get: () => icon });
    if (name === '@/hooks/useBetaFeatures') return { useBetaFeatures: () => ({ ...fixture.access, loading: fixture.betaLoading, hasBetaFeature: () => false }) };
    if (name === '@/lib/classConfigs') return configs;
    if (name === '@/lib/classIcons') return classIcons;
    if (name === '@/lib/setupLibrary') return library;
    if (name === '@/lib/setupLibraryAccess') return access;
    if (name === '@/lib/customCar') return custom;
    if (name === '@/lib/pavementSetupValues') return pavementValues;
    if (name === '@/hooks/useRelease2027Controls') return { useRelease2027Controls: () => ({}) };
    if (name === '@/features/track-trace/api') return { useTrackTraceEnabled: () => false };
    if (name === '@/features/track-trace/useTrackTrace') return { useTrackTracePermission: () => ({}) };
    if (name.startsWith('@/features/track-trace/')) return { __esModule: true, default: empty };
    if (name === '@/hooks/useTestingAccountAccess') return { useTestingAccountAccess: () => null, testingClassReadOnly: () => false };
    if (name === '@/lib/analytics') return { trackEvent() {}, trackScreen() {}, setAnalyticsRacingContext() {}, enterAnalyticsScreen: () => () => {} };
    if (name === '@/hooks/useAnalyticsVisibility') return { useAnalyticsVisibility: () => () => {} };
    if (name === './Subscription2027Plans' || name === './ClassArtwork') return { __esModule: true, default: empty };
    if (name === './homeActionStyles') return {};
    if (name in modules) return { __esModule: true, ...modules[name] };
    throw new Error(`Unstubbed dependency ${name}`);
  }, output, output.exports);
  return output.exports.default;
}
const How = compile('components/HowOnlyFastWorks.tsx');
const membershipExports = {};
const planSource = readFileSync(new URL('../src/lib/membership.ts', import.meta.url), 'utf8').match(/export const PLANS:[\s\S]*?\n\];/)[0];
new Function('exports', ts.transpileModule(planSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(membershipExports);
const Plan = compile('components/PlanSelection.tsx', { './TestSubscriptionGate': { default: wrapper }, '@/lib/membership': membershipExports, './MembershipComparison': { default: empty }, './MembershipPaidAction': { default: ({ tier, onboarding, userId }) => {
  assert.equal(onboarding, true); assert.ok(userId, 'Authentication must precede billing');
  return React.createElement('button', { 'data-paid-tier': tier }, `Choose ${tier === 'pro' ? 'Pro' : 'Teams'}`);
} }, '@/lib/paymentVisibility': { hideExternalPayments: true }, '@/lib/nativePurchases': { nativePurchasesEnabled: false } });
const Selection = compile('components/OnboardingFlow.tsx', { './PlanSelection': { default: Plan } });
const Auth = ({ isOpen, onClose }) => {
  const [signup, setSignup] = React.useState(false);
  return isOpen ? React.createElement('div', null,
    React.createElement('h2', null, signup ? 'Create Account' : 'Sign In'),
    React.createElement('button', { onClick: () => setSignup(true) }, 'Create Account'),
    React.createElement('button', { onClick: onClose }, 'Dismiss login')) : null;
};
const App = compile('components/AppLayout.tsx', {
  './CustomCarSheet': { CustomCarGate: wrapper },
  '@/lib/supabase': { supabase: {
    auth: {
      signOut: async options => {
        assert.deepEqual(options, { scope: 'local' });
        if (fixture.logoutError) return { error: new Error('offline') };
        fixture.user = null;
        fixture.authListener('SIGNED_OUT', null);
        return { error: null };
      },
      onAuthStateChange: handler => { fixture.authListener = handler; return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => fixture.initialSession || ({ data: { session: fixture.user ? { user: fixture.user } : null } }),
      updateUser: async ({ data }) => { fixture.metadataWrites.push(data); fixture.user = { ...fixture.user, user_metadata: data }; fixture.authListener('USER_UPDATED', { user: fixture.user }); return { data: { user: fixture.user }, error: null }; },
    },
    from: () => {
      const query = {
        select: () => query, eq: () => query, not: () => query, order: () => query, limit: () => query, retry: () => query,
        abortSignal: async () => ({ data: fixture.savedClass ? [{ race_class: fixture.savedClass }] : [],
          error: fixture.offline ? new Error('Offline') : null, status: fixture.offline ? 0 : 200 }),
      };
      return query;
    },
  } },
  './AccessibleAnnouncer': { AnnouncerProvider: wrapper },
  './SkipLink': { default: empty },
  './SplashScreen': { default: ({ onComplete }) => React.createElement('button', { onClick: onComplete }, 'End splash') },
  './OnboardingFlow': { default: Selection },
  './HowOnlyFastWorks': { default: How },
  './Header': { default: ({ onOpenHowOnlyFastWorks }) => React.createElement('button', { onClick: onOpenHowOnlyFastWorks }, 'Replay help') },
  './SetupDashboard': { default: ({ selectedCar, landingRequest, classLocksEnabled }) => React.createElement('div', { 'data-landing': true, 'data-landing-request': landingRequest, 'data-class-locks': classLocksEnabled }, `Landing: ${selectedCar}`) },
  './AuthModal': { default: Auth },
  './CookieConsent': { default: empty },
  './Footer': { default: empty },
  './LegalModal': { default: empty },
  './ClassChangeModal': { default: empty },
  'react-router-dom': { useNavigate: () => () => { throw new Error('Unexpected route redirect'); } },
  '@/lib/membership': { getEffectiveTier: () => 'rookie', readMembership: () => ({}) },
  '@/lib/activeClass': {
    getActiveClassState: async () => { assert.ok(fixture.user, 'Guests cannot read account onboarding state'); if (fixture.offline) throw new Error('Offline'); return fixture.deferredState || { active_class: fixture.activeClass, unlimited: fixture.access === experiment, ...fixture.progress }; },
    saveOnboardingProgress: async (step, discipline, car) => {
      assert.ok(fixture.user, 'Guests cannot write account onboarding state');
      if (fixture.rejectProgress) throw new Error('Offline');
      fixture.progressWrites.push({ step, discipline, car });
      fixture.progress = { onboarding_step: step, onboarding_discipline: discipline, onboarding_race_class: car };
      return { active_class: fixture.activeClass, unlimited: fixture.access === experiment, ...fixture.progress };
    },
    completeRacingOnboarding: async () => {
      const car = fixture.progress.onboarding_race_class === 'GT3' ? 'road_gt3' : fixture.progress.onboarding_race_class;
      fixture.initializations.push(car);
      if (fixture.rejectClass) throw new Error('CLASS_INVALID');
      fixture.activeClass = car;
      fixture.progress.onboarding_step = 'complete';
      return { active_class: car, unlimited: fixture.access === experiment, ...fixture.progress };
    },
  },
  '@/lib/testAccount': { resetTestAccountData: () => { throw new Error('Account reset must not run'); } },
  '@/lib/betaFeatures': { BETA_FEATURES: { testAccountReset: 'test_account_reset' } },
  '@/lib/filePickerState': { isOnlyFastFilePickerOpen: () => false },
  '@/lib/authUiTransition': { resolveAuthUiTransition },
});
const Home = compile('components/HomeLanding.tsx');
const Chassis = compile('components/ChassisSetupForm.tsx');
const PreviewLanding = compile('components/SetupPreviewLanding.tsx', {
  './HomeLanding': { default: Home }, './ChassisSetupForm': { default: Chassis },
  './CustomCarSheet': { CustomSheetFields: empty },
});
const Preview = compile('pages/OnboardingPreview.tsx', { '@/components/HowOnlyFastWorks': { default: How }, '@/components/OnboardingFlow': { default: Selection }, '@/components/SetupPreviewLanding': { default: PreviewLanding } });
const ChangeClass = compile('components/ClassChangeModal.tsx', {
  '@/lib/paymentVisibility': { isMedianIOSApp: false },
  '@/lib/activeClass': {
    sameClass: (a, b) => a?.trim().toLowerCase() === b?.trim().toLowerCase(),
    getActiveClassState: async () => ({ unlimited: fixture.access === experiment || fixture.team, can_change: fixture.access === experiment || fixture.eligible, next_eligible_at: '2026-11-12T15:30:00Z' }),
    changeActiveClass: async car => { fixture.initializations.push(car); if (fixture.rejectChange) throw new Error('CLASS_CHANGE_COOLDOWN:2026-11-12T15:30:00Z'); return { active_class: car }; },
    formatEligibleDate: value => value,
  },
});

function reset(options = {}) {
  fixture = { user: { id: 'new-id', user_metadata: {} }, activeClass: null, savedClass: null, access: CLOSED_BETA_ACCESS, betaLoading: false, metadataWrites: [], initializations: [], progress: {}, progressWrites: [], ...options };
  const store = new Map(Object.entries(options.storage || {}));
  globalThis.localStorage = { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) };
  const session = new Map(Object.entries(options.session || {}));
  globalThis.sessionStorage = { getItem: key => session.get(key) || null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) };
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  return store;
}
const buttons = root => root.findAllByType('button');
async function click(root, label) {
  const button = buttons(root).find(b => text(b) === label && b.props['aria-hidden'] !== true);
  assert.ok(button, `Missing button ${label}`);
  await act(async () => { await button.props.onClick(); });
}
async function mount(component = App) {
  let view;
  await act(async () => { view = create(React.createElement(component)); });
  if (component === App) await click(view.root, 'End splash');
  return view;
}
const heading = (root, label) => root.findAll(n => ['h1', 'h2', 'h3'].includes(n.type) && text(n) === label).length > 0;
const landing = root => root.findAll(n => n.props['data-landing']).length > 0;

for (const [id, label, discipline] of [
  ['micro_sprint', 'Micro Sprint', 'Dirt Track Oval'], ['quarter_midget', 'Quarter Midget', 'Dirt Track Oval'],
  ['quarter_midget', 'Quarter Midget', 'Pavement Oval'], ['junior_sprint', 'Junior Sprint', 'Dirt Track Oval'],
  ['mini_dwarf', 'Mini Dwarf', 'Dirt Track Oval'],
]) test(`${label} from ${discipline}: successful initialization ends at landing without opening a setup`, async () => {
  reset({ access: id === 'micro_sprint' ? CLOSED_BETA_ACCESS : experiment });
  const view = await mount();
  await skipIntro(view.root);
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith(discipline + ' -')).props.onClick());
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith(label + ' -')).props.onClick());
  assert.equal(landing(view.root), false);
  await click(view.root, 'Continue Free');
  assert.ok(landing(view.root));
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), `Landing: ${id}`);
  assert.deepEqual(fixture.initializations, [id]);
  assert.equal(view.root.findAllByType('input').length, 0);
  await act(async () => view.unmount());
});
async function requiredSlides(root) {
  for (let i = 0; i < 4; i++) await click(root, 'Next');
  assert.ok(heading(root, 'SEE WHAT YOUR CAR IS DOING.'));
}
async function skipIntro(root) {
  if (heading(root, 'STOP GUESSING. START GETTING FASTER.')) await requiredSlides(root);
  await click(root, 'Skip Intro');
}

test('eight-slide intro keeps navigation mounted; Skip is shown only on slides 5–8', async () => {
  reset(); let skipped = 0, completed = 0; let view;
  await act(async () => { view = create(React.createElement(How, { onComplete() { completed++; }, onSkip() { skipped++; } })); });
  const card = view.root.findByType('section');
  const navigation = view.root.findByProps({ 'aria-label': 'Introduction navigation' });
  for (let slide = 1; slide <= 8; slide++) {
    assert.equal(view.root.findByType('section'), card);
    assert.equal(view.root.findByProps({ 'aria-label': 'Introduction navigation' }), navigation);
    assert.equal(buttons(view.root).filter(b => text(b) === 'Skip Intro').length, slide >= 5 ? 1 : 0);
    assert.equal(buttons(view.root).filter(b => /Close/.test(text(b))).length, 0);
    assert.equal(view.root.findAll(n => n.props['aria-roledescription'] === 'slide').length, 1);
    if (slide >= 5) await click(view.root, 'Skip Intro');
    if (slide < 8) await click(view.root, 'Next');
  }
  assert.equal(skipped, 4);
  await click(view.root, 'LET’S GET FASTER');
  assert.equal(completed, 1);
  for (let slide = 7; slide >= 1; slide--) {
    await act(async () => view.root.findByProps({ 'aria-label': 'Previous slide' }).props.onClick());
    assert.ok(view.root.findByProps({ 'aria-label': 'Slide ' + slide + ' of 8' }));
    assert.equal(buttons(view.root).filter(b => text(b) === 'Skip Intro').length, slide >= 5 ? 1 : 0);
  }
  await act(async () => view.unmount());
});

test('pending save blocks all intro exits and slide changes; member login is preserved', async () => {
  reset(); let logins = 0; let view;
  const props = { onComplete: () => assert.fail('Pending completion'), onSkip: () => assert.fail('Pending skip'), onLogin: () => { logins++; } };
  await act(async () => { view = create(React.createElement(How, props)); });
  await click(view.root, 'Already a member? Login here');
  assert.equal(logins, 1);
  await requiredSlides(view.root);
  await act(async () => view.update(React.createElement(How, { ...props, pending: true })));
  assert.ok(buttons(view.root).every(button => button.props.disabled));
  await click(view.root, 'Skip Intro');
  assert.ok(view.root.findByProps({ 'aria-label': 'Slide 5 of 8' }));
  await act(async () => view.unmount());
});

test('A/F: configured returning user enters landing; replay Skip preserves class and onboarding data', async () => {
  reset({ user: { id: 'existing', user_metadata: { onboarding_completed: true } }, activeClass: 'Dwarf Cars' });
  const view = await mount();
  assert.ok(landing(view.root));
  await click(view.root, 'Replay help');
  assert.equal(buttons(view.root).some(b => text(b) === 'Close'), false);
  assert.ok(view.root.findByProps({ 'aria-label': 'Slide 1 of 8' }));
  await click(view.root, 'Skip Intro');
  assert.ok(landing(view.root));
  assert.deepEqual(fixture.metadataWrites, []);
  assert.deepEqual(fixture.initializations, []);
  await act(async () => view.unmount());
});

test('B/E: new user ignores stale class/membership; Skip exits to discipline selection with production options', async () => {
  reset({ user: { id: 'new-id', user_metadata: { membership_tier: 'pro' } }, storage: { onlyfast_car: 'GT3', onlyfast_membership: '{"membership_tier":"team"}', onlyfast_onboarding_completed_guest: 'true' } });
  const view = await mount();
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.equal(landing(view.root), false);
  assert.deepEqual(fixture.initializations, []);
  assert.equal(buttons(view.root).some(b => text(b) === 'Close'), false);
  assert.ok(view.root.findByProps({ 'aria-label': 'Slide 1 of 8' }));
  await click(view.root, 'Skip Intro');
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(landing(view.root), false);
  const categories = buttons(view.root).filter(b => / - /.test(b.props['aria-label'] || ''));
  assert.equal(categories.length, 3);
  await act(async () => categories[0].props.onClick());
  assert.ok(heading(view.root, 'Select Your Car'));
  assert.equal(buttons(view.root).some(b => /GT3|Legends/.test(text(b))), false);
  assert.equal(buttons(view.root).filter(b => / - /.test(b.props['aria-label'] || '')).length, 13);
  await act(async () => view.unmount());
});

test('D: every Next advances one slide; final button ends at Select Discipline', async () => {
  reset();
  const view = await mount();
  await requiredSlides(view.root);
  for (let i = 0; i < 3; i++) await click(view.root, 'Next');
  assert.ok(heading(view.root, 'FASTER STARTS HERE.'));
  await click(view.root, 'LET’S GET FASTER');
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(landing(view.root), false);
  assert.deepEqual(fixture.metadataWrites, []);
  assert.equal(fixture.progress.onboarding_step, 'discipline');
  await act(async () => view.unmount());
});

test('Skip after halfway persists only discipline progress and Rookie still requires class plus plan selection', async () => {
  reset();
  const view = await mount();
  assert.equal(buttons(view.root).filter(b => text(b) === 'Already a member? Login here').length, 0);
  assert.equal(view.root.findByType('main').props.id, 'main-content');
  await skipIntro(view.root);
  assert.deepEqual(fixture.progressWrites, [{ step: 'discipline', discipline: undefined, car: undefined }]);
  assert.equal(landing(view.root), false);
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dirt Track Oval -')).props.onClick());
  assert.equal(landing(view.root), false);
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dwarf Cars -')).props.onClick());
  assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
  assert.equal(buttons(view.root).filter(b => b.props['data-paid-tier']).length, 2);
  assert.deepEqual(fixture.initializations, []);
  await click(view.root, 'Continue Free');
  assert.ok(landing(view.root));
  await act(async () => view.unmount());
  const returning = await mount();
  assert.ok(landing(returning.root));
  await act(async () => returning.unmount());
});

test('incomplete and mismatched saved plans return to the required discipline or class step', async () => {
  for (const [discipline, car, title] of [[null, null, 'Select Your Discipline'],
    ['dirt_oval', null, 'Select Your Car'], ['dirt_oval', 'road_gt3', 'Select Your Car']]) {
    reset(); let view;
    await act(async () => { view = create(React.createElement(Selection, { initialStep: 'plan', initialDiscipline: discipline,
      initialClass: car, onComplete: () => assert.fail('Incomplete draft cannot complete') })); });
    assert.ok(heading(view.root, title));
    assert.equal(heading(view.root, 'Choose Your OnlyFast Plan'), false);
    await act(async () => view.unmount());
  }
});

test('C: flagged test@test.com sees three selectable disciplines, selects GT3; failed RPC cannot enter landing', async () => {
  reset({ user: { id: 'test-id', email: 'test@test.com', user_metadata: { onboarding_completed: true } }, access: experiment, rejectClass: true });
  const view = await mount();
  assert.ok(heading(view.root, 'Select Your Discipline'));
  const categories = buttons(view.root).filter(b => / - /.test(b.props['aria-label'] || ''));
  assert.equal(categories.length, 3);
  await act(async () => categories.find(b => b.props['aria-label'].startsWith('Road Racing -')).props.onClick());
  const gt3 = buttons(view.root).find(b => b.props['aria-label']?.startsWith('GT3 -'));
  assert.ok(gt3);
  await act(async () => gt3.props.onClick());
  assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
  await click(view.root, 'Continue Free');
  assert.equal(landing(view.root), false);
  assert.match(view.root.findByProps({ role: 'alert' }).children.join(''), /could not be completed/);
  fixture.rejectClass = false;
  await click(view.root, 'Continue Free');
  assert.ok(landing(view.root));
  assert.deepEqual(fixture.initializations, ['road_gt3', 'road_gt3']);
  await act(async () => view.unmount());
});

test('unconfigured legacy user goes to restored discipline selection', async () => {
  reset({ user: { id: 'unflagged-test', email: 'test@test.com', user_metadata: { onboarding_completed: true } } });
  const view = await mount();
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(buttons(view.root).filter(b => / - /.test(b.props['aria-label'] || '')).length, 3);
  await act(async () => view.unmount());
});

test('login from onboarding rechecks the new account; dismissing login does not complete onboarding', async () => {
  reset({ user: null });
  const view = await mount();
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.equal(text(view.root).includes('Create an account or sign in to choose your discipline'), false);
  await click(view.root, 'Already a member? Login here');
  assert.ok(heading(view.root, 'Sign In'));
  await click(view.root, 'Dismiss login');
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.deepEqual(fixture.metadataWrites, []);
  await skipIntro(view.root);
  assert.deepEqual(fixture.progressWrites, []);
  await click(view.root, 'Create Account');
  assert.ok(heading(view.root, 'Create Account'));
  fixture.user = { id: 'signed-up-id', user_metadata: {} };
  fixture.progress = { onboarding_step: 'tutorial' };
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.deepEqual(fixture.progressWrites, [{ step: 'discipline', discipline: undefined, car: undefined }]);
  assert.equal(landing(view.root), false);
  await act(async () => view.unmount());
});

test('successful sign-in keeps the guest intro complete and saves discipline progress exactly once', async () => {
  reset({ user: null, progress: { onboarding_step: 'tutorial' } });
  const view = await mount();
  await click(view.root, 'Already a member? Login here');
  const completeAuth = view.root.findByType(Auth).props.onAuthenticated;
  assert.equal(typeof completeAuth, 'function');
  fixture.user = { id: 'returning-testflight-user', user_metadata: {} };
  await act(async () => {
    fixture.authListener('SIGNED_IN', { user: fixture.user });
    completeAuth();
  });
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'), false);
  assert.deepEqual(fixture.progressWrites, [{ step: 'discipline', discipline: undefined, car: undefined }]);
  await act(async () => view.unmount());
  const reopened = await mount();
  assert.ok(heading(reopened.root, 'Select Your Discipline'));
  assert.equal(fixture.progressWrites.length, 1);
  await act(async () => reopened.unmount());
});

test('changing authenticated identity clears the previous class; token refresh preserves the mounted landing', async () => {
  reset({ user: { id: 'old-id', user_metadata: { onboarding_completed: true } }, activeClass: 'Modified' });
  const view = await mount();
  const originalLanding = view.root.findByProps({ 'data-landing': true });
  await act(async () => fixture.authListener('TOKEN_REFRESHED', { user: fixture.user }));
  assert.equal(view.root.findByProps({ 'data-landing': true }), originalLanding);
  fixture.user = { id: 'new-id', user_metadata: {} };
  fixture.activeClass = null;
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.equal(landing(view.root), false);
  await act(async () => view.unmount());
});

for (const action of ['finish', 'skip']) {
  test(`guest ${action}: original tutorial → existing auth → signup → discipline/class → free plan → landing`, async () => {
    reset({ user: null, progress: { onboarding_step: 'tutorial' } });
    const view = await mount();
    assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
    assert.ok(buttons(view.root).some(b => text(b) === 'Next'));
    if (action === 'finish') {
      await requiredSlides(view.root);
      for (let i = 0; i < 3; i++) await click(view.root, 'Next');
      await click(view.root, 'LET’S GET FASTER');
    } else await skipIntro(view.root);
    assert.ok(heading(view.root, 'Sign In'));
    assert.equal(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'), false);
    assert.equal(heading(view.root, 'Select Your Discipline'), false);
    assert.deepEqual(fixture.progressWrites, []);
    assert.deepEqual(fixture.initializations, []);
    await click(view.root, 'Create Account');
    fixture.user = { id: `signup-${action}`, user_metadata: {} };
    await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
    assert.ok(heading(view.root, 'Select Your Discipline'));
    assert.equal(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'), false);
    assert.equal(landing(view.root), false);
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dirt Track Oval -')).props.onClick());
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dwarf Cars -')).props.onClick());
    assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
    assert.equal(buttons(view.root).filter(b => b.props['data-paid-tier']).length, 2);
    assert.deepEqual(fixture.initializations, []);
    await click(view.root, 'Continue Free');
    assert.ok(landing(view.root));
    await act(async () => view.unmount());
    const returning = await mount();
    assert.ok(landing(returning.root));
    await act(async () => returning.unmount());
  });
}

test('guest navigation survives email-confirmation wait/reload but never overrides a saved account step', async () => {
  reset({ user: null, progress: { onboarding_step: 'tutorial' } });
  let view = await mount();
  await skipIntro(view.root);
  await click(view.root, 'Create Account');
  // Registration requiring email confirmation has not authenticated a user.
  assert.deepEqual(fixture.progressWrites, []);
  await act(async () => view.unmount());
  sessionStorage.removeItem('onlyfast_guest_tutorial_seen'); // Email link opens another tab.
  view = await mount();
  assert.ok(heading(view.root, 'Sign In'));
  assert.equal(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'), false);
  fixture.user = { id: 'verified', user_metadata: {} };
  fixture.progress = { onboarding_step: 'vehicle', onboarding_discipline: 'road_course' };
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(heading(view.root, 'Select Your Car'));
  assert.deepEqual(fixture.progressWrites, []);
  assert.equal(landing(view.root), false);
  await act(async () => view.unmount());
});

test('completed account signs in directly to landing; logout/account switch clears the previous racing profile', async () => {
  reset({ user: null });
  const view = await mount();
  await click(view.root, 'Already a member? Login here');
  fixture.user = { id: 'completed', user_metadata: {} };
  fixture.activeClass = 'Dwarf Cars';
  fixture.progress = { onboarding_step: 'complete' };
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(landing(view.root));
  assert.deepEqual(fixture.progressWrites, []);
  fixture.user = null;
  await act(async () => fixture.authListener('SIGNED_OUT', null));
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.equal(landing(view.root), false);
  await skipIntro(view.root);
  fixture.user = { id: 'other', user_metadata: {} };
  fixture.activeClass = null;
  fixture.progress = { onboarding_step: 'plan', onboarding_discipline: 'road_course', onboarding_race_class: 'road_gt3' };
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
  assert.equal(landing(view.root), false);
  assert.deepEqual(fixture.progressWrites, []);
  await act(async () => view.unmount());
});

test('late initial session cannot restore an earlier identity after sign-in', async () => {
  let resolveInitial;
  reset({ user: null, initialSession: new Promise(resolve => { resolveInitial = resolve; }) });
  const view = await mount();
  fixture.user = { id: 'current', user_metadata: {} };
  fixture.activeClass = 'road_gt3';
  fixture.progress = { onboarding_step: 'complete' };
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  assert.ok(landing(view.root));
  await act(async () => resolveInitial({ data: { session: { user: { id: 'old', user_metadata: {} } } } }));
  assert.ok(landing(view.root));
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), 'Landing: road_gt3');
  await act(async () => view.unmount());
});

test('navigation storage cannot complete an unconfigured account or authorize paid access', async () => {
  reset({ session: { onlyfast_guest_tutorial_seen: 'true' }, progress: { onboarding_step: 'tutorial' } });
  const view = await mount();
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(landing(view.root), false);
  assert.deepEqual(fixture.initializations, []);
  assert.deepEqual(fixture.metadataWrites, []);
  await act(async () => view.unmount());
});

test('membership refresh updates server class allowance without replaying onboarding or changing the active vehicle', async () => {
  reset({ activeClass: 'Dwarf Cars' });
  const view = await mount();
  assert.equal(view.root.findByProps({ 'data-landing': true }).props['data-class-locks'], true);
  fixture.access = experiment;
  await act(async () => window.dispatchEvent(new Event('membership-updated')));
  assert.equal(view.root.findByProps({ 'data-landing': true }).props['data-class-locks'], false);
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), 'Landing: Dwarf Cars');
  assert.deepEqual(fixture.progressWrites, []);
  fixture.access = CLOSED_BETA_ACCESS;
  await act(async () => window.dispatchEvent(new Event('membership-updated')));
  assert.equal(view.root.findByProps({ 'data-landing': true }).props['data-class-locks'], true);
  await act(async () => view.unmount());
});

test('preview Finish/Skip uses the real discipline/class screens without writing profile/class state', async () => {
  reset({ access: experiment });
  const view = await mount(Preview);
  await requiredSlides(view.root);
  await skipIntro(view.root);
  assert.ok(heading(view.root, 'Select Your Discipline'));
  assert.equal(buttons(view.root).filter(b => / - /.test(b.props['aria-label'] || '')).length, 3);
  assert.deepEqual(fixture.metadataWrites, []);
  assert.deepEqual(fixture.initializations, []);
  await act(async () => view.unmount());
});

test('unavailable disciplines have no pointer/keyboard handlers, including flagged accounts and resumed plans', async () => {
  for (const accessSnapshot of [CLOSED_BETA_ACCESS, experiment]) {
    reset({ access: accessSnapshot });
    let view;
    await act(async () => { view = create(React.createElement(Selection, { onComplete: () => assert.fail('Unavailable completion') })); });
    for (const name of ['RC Racing', 'Motorcycle Racing']) {
      const card = view.root.findByProps({ 'aria-label': name + ' - Coming Soon' });
      assert.equal(String(card.props['aria-disabled']), 'true');
      assert.equal(card.props.onClick, undefined);
      assert.equal(card.props.onKeyDown, undefined);
      assert.equal(card.props.tabIndex, undefined);
      assert.match(text(card), /COMING SOON/);
    }
    await act(async () => view.unmount());
    for (const [discipline, car] of [['rc', 'RC 1/8 Buggy'], ['motorcycle', 'Supersport']]) {
      await act(async () => { view = create(React.createElement(Selection, { initialStep: 'plan', initialDiscipline: discipline,
        initialClass: car, onComplete: () => assert.fail('Unavailable completion'), onProgress: () => assert.fail('Unavailable progress') })); });
      assert.ok(heading(view.root, 'Select Your Discipline'));
      assert.equal(heading(view.root, 'Choose Your OnlyFast Plan'), false);
      await act(async () => view.unmount());
    }
  }
});

test('returning user recovers their own saved class without adopting the device-wide class', async () => {
  reset({ savedClass: 'Sport Mod', storage: { onlyfast_car: 'GT3' } });
  const view = await mount();
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), 'Landing: Sport Mod');
  assert.deepEqual(fixture.initializations, []);
  await act(async () => view.unmount());
});

test('successful empty server state overrides cached class; offline fallback is scoped to the current user', async () => {
  reset({ user: { id: 'new-id', user_metadata: { onboarding_completed: true } }, storage: { onlyfast_car: 'GT3', 'onlyfast_car_new-id': 'Modified' } });
  let view = await mount();
  assert.ok(heading(view.root, 'Select Your Discipline'));
  await act(async () => view.unmount());
  reset({ offline: true, storage: { onlyfast_car: 'GT3', 'onlyfast_car_new-id': 'Modified' } });
  view = await mount();
  await act(async () => new Promise(resolve => setTimeout(resolve, 400)));
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), 'Landing: Modified');
  await act(async () => view.unmount());
});

test('a failed startup shows an actionable retry and never treats an unknown profile as a new account', async () => {
  reset({ offline: true });
  const view = await mount();
  await act(async () => new Promise(resolve => setTimeout(resolve, 400)));
  assert.ok(view.root.findByProps({ role: 'alert' }));
  assert.ok(!heading(view.root, 'Select Your Discipline'));
  fixture.offline = false;
  fixture.activeClass = 'Modified';
  await act(async () => view.root.findByType('button').props.onClick());
  assert.equal(text(view.root.findByProps({ 'data-landing': true })), 'Landing: Modified');
  await act(async () => view.unmount());
});

test('late previous-account class lookup cannot overwrite the newly authenticated account', async () => {
  let resolvePrevious;
  reset({ user: { id: 'old-id', user_metadata: {} }, deferredState: new Promise(resolve => { resolvePrevious = resolve; }) });
  const view = await mount();
  assert.equal(landing(view.root), false);
  fixture.user = { id: 'new-id', user_metadata: {} };
  fixture.deferredState = null;
  await act(async () => fixture.authListener('SIGNED_IN', { user: fixture.user }));
  await act(async () => resolvePrevious({ active_class: 'GT3', unlimited: true }));
  assert.ok(heading(view.root, 'STOP GUESSING. START GETTING FASTER.'));
  assert.equal(landing(view.root), false);
  await act(async () => view.unmount());
});

test('class-change modal uses existing server test bypass while preserving normal-user cooldown', async () => {
  reset({ access: experiment });
  let selected;
  let closed = false;
  const props = { isOpen: true, user: { id: 'test-id' }, tier: 'rookie', currentClass: 'Dwarf Cars', onClose: () => { closed = true; }, onChanged: car => { selected = car; }, onUpgrade() {} };
  let view;
  await act(async () => { view = create(React.createElement(ChangeClass, props)); });
  await act(async () => view.root.findByProps({ id: 'active-discipline-select' }).props.onChange({ target: { value: 'road_course' } }));
  assert.ok(view.root.findByProps({ id: 'active-class-select' }).findAllByType('option').some(option => option.props.value === 'GT3'), 'historical vehicle remains selectable');
  await act(async () => view.root.findByProps({ id: 'active-class-select' }).props.onChange({ target: { value: 'GT3' } }));
  await click(view.root, 'Change Class');
  assert.equal(selected, 'GT3');
  assert.equal(closed, true);
  assert.deepEqual(fixture.initializations, ['GT3']);
  await act(async () => view.unmount());
  reset();
  await act(async () => { view = create(React.createElement(ChangeClass, { ...props, user: { id: 'normal-id' } })); });
  assert.equal(view.root.findAllByType('select').length, 0);
  assert.ok(heading(view.root, 'Class change unavailable'));
  await act(async () => view.unmount());
});

test('Rookie and Pro see the warning before commit; Cancel writes nothing; Confirm changes once', async () => {
  for (const tier of ['rookie','pro']) {
    reset({ eligible: true });
    let closed = false;
    let selected;
    const props = { isOpen: true, user: { id: 'new-id' }, tier, currentClass: 'Dwarf Cars',
      onClose: () => { closed = true; }, onChanged: car => { selected = car; }, onUpgrade() {} };
    let view;
    await act(async () => { view = create(React.createElement(ChangeClass, props)); });
    await act(async () => view.root.findByProps({ id: 'active-discipline-select' }).props.onChange({ target: { value: 'road_course' } }));
    await act(async () => view.root.findByProps({ id: 'active-class-select' }).props.onChange({ target: { value: 'GT3' } }));
    await click(view.root, 'Continue');
    assert.ok(heading(view.root, 'Confirm vehicle change'));
    assert.match(text(view.root), /NOT be deleted/);
    assert.match(text(view.root), /once every 30 days/);
    assert.deepEqual(fixture.initializations, []);
    await click(view.root, 'Cancel');
    assert.equal(closed, true);
    assert.equal(selected, undefined);
    assert.deepEqual(fixture.initializations, []);
    closed = false;
    await click(view.root, 'Confirm Change');
    assert.deepEqual(fixture.initializations, ['GT3']);
    assert.equal(selected, 'GT3');
    await act(async () => view.unmount());
  }
});

test('server cooldown rejection after warning displays the authoritative eligible date', async () => {
  reset({ eligible: true, rejectChange: true });
  let view;
  await act(async () => { view = create(React.createElement(ChangeClass, { isOpen: true, user: fixture.user,
    tier: 'pro', currentClass: 'Dwarf Cars', onClose() {}, onChanged() { assert.fail('Blocked change'); }, onUpgrade() {} })); });
  await act(async () => view.root.findByProps({ id: 'active-class-select' }).props.onChange({ target: { value: 'Modified' } }));
  await click(view.root, 'Continue');
  await click(view.root, 'Confirm Change');
  assert.ok(heading(view.root, 'Class change unavailable'));
  assert.match(text(view.root), /2026-11-12T15:30:00Z/);
  await act(async () => view.unmount());
});

test('unfinished discipline, vehicle and plan steps resume from server after remount', async () => {
  for (const [step,title] of [['discipline','Select Your Discipline'],['vehicle','Select Your Car'],['plan','Choose Your OnlyFast Plan']]) {
    reset({ progress: { onboarding_step: step, onboarding_discipline: 'road_course', onboarding_race_class: 'GT3' } });
    let view = await mount();
    assert.ok(heading(view.root, title));
    assert.equal(landing(view.root), false);
    await act(async () => view.unmount());
    view = await mount();
    assert.ok(heading(view.root, title));
    assert.deepEqual(fixture.initializations, []);
    if (step === 'plan') {
      const paid = buttons(view.root).filter(b => b.props['data-paid-tier']);
      assert.equal(paid.length, 2);
      for (const button of paid) assert.ok(['pro', 'team'].includes(button.props['data-paid-tier']));
      await click(view.root, 'Continue Free');
      assert.ok(landing(view.root));
      assert.deepEqual(fixture.initializations, ['road_gt3']);
    }
    await act(async () => view.unmount());
  }
});

test('Dirt Track Dwarf Cars waits for Rookie selection and progress failures stay on the current step', async () => {
  reset();
  const view = await mount();
  await requiredSlides(view.root);
  await skipIntro(view.root);
  fixture.rejectProgress = true;
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dirt Track Oval -')).props.onClick());
  assert.ok(heading(view.root, 'Select Your Discipline'));
  fixture.rejectProgress = false;
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dirt Track Oval -')).props.onClick());
  await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Dwarf Cars -')).props.onClick());
  assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
  assert.deepEqual(fixture.initializations, []);
  await click(view.root, 'Continue Free');
  assert.ok(landing(view.root));
  assert.deepEqual(fixture.initializations, ['Dwarf Cars']);
  await act(async () => view.unmount());
});

for (const car of ['road_spec_miata', 'road_gt3', 'road_karts', 'road_ta2']) {
  test('A/B/C: first-run Road Racing ' + car + ' initializes before landing, without requesting an editor', async () => {
    reset();
    const view = await mount();
    await requiredSlides(view.root);
    await skipIntro(view.root);
    const road = buttons(view.root).find(b => b.props['aria-label']?.startsWith('Road Racing -'));
    await act(async () => road.props.onClick());
    const selected = buttons(view.root).find(b => b.props['aria-label']?.startsWith(library.setupClassLabel(car) + ' -'));
    await act(async () => selected.props.onClick());
    assert.ok(heading(view.root, 'Choose Your OnlyFast Plan'));
    await click(view.root, 'Continue Free');
    assert.ok(landing(view.root));
    assert.equal(view.root.findByProps({ 'data-landing': true }).props['data-landing-request'], 1);
    assert.deepEqual(fixture.initializations, [car]);
    await act(async () => view.unmount());
  });
}

for (const car of ['road_karts']) {
  test('G/E: actual protected preview ends on real landing for ' + car + '; explicit New Setup opens its form', async () => {
    reset({ access: experiment });
    const view = await mount(Preview);
    await requiredSlides(view.root);
    await skipIntro(view.root);
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Road Racing -')).props.onClick());
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith(library.setupClassLabel(car) + ' -')).props.onClick());
    await click(view.root, 'Continue Free');
    assert.equal(view.root.findAllByType(Home).length, 1);
    assert.equal(view.root.findAllByType(Chassis).length, 0);
    await click(view.root, 'New Setup');
    assert.ok(heading(view.root, library.setupClassLabel(car) + ' Setup Sheet'));
    assert.equal(view.root.findAllByType(Chassis).length, 1);
    assert.equal(view.root.findAllByType(Home).length, 0);
    await click(view.root, 'Back to landing');
    assert.equal(view.root.findAllByType(Home).length, 1);
    assert.deepEqual(fixture.initializations, []);
    assert.deepEqual(fixture.metadataWrites, []);
    await act(async () => view.unmount());
  });
}

// Execute the actual dashboard effects and New Setup handler. This catches
// restoration of a recent setup (including Custom Car) after initialization.
function dashboardEffect(marker, scope) {
  const source = readFileSync(new URL('../src/components/SetupDashboard.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('dashboard.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression;
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect' && node.arguments[0]?.getText(ast).includes(marker)) expression = node.arguments[0].getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(expression, marker);
  const js = ts.transpileModule('const callback = ' + expression, { compilerOptions: { target: ts.ScriptTarget.ES2021 } }).outputText;
  return new Function(...Object.keys(scope), js + '\nreturn callback;')(...Object.values(scope));
}

test('E/F: actual dashboard blocks stale setup restoration after selection, keeps returning landing and explicit New Setup', async () => {
  let route = 'home';
  let reads = 0;
  let resume = false;
  const scope = { stateLoaded: true, resumeAttempted: false, landingRequest: 1, selectedCar: 'Custom Car', CUSTOM_CAR: 'Custom Car', savedMeta: {},
    setActiveView: value => { route = value; }, setResumeAttempted: value => { resume = value; },
    setActiveTab() {}, readSavedDashboardRoute: () => { reads++; return { view: 'setup', timestamp: Date.now() }; }, IDLE_HOME_TIMEOUT_MS: 1800000 };
  dashboardEffect('const restoreSavedRoute', scope)();
  assert.equal(route, 'home');
  assert.equal(reads, 0, 'no recent setup opened/read simply because a class was selected');
  route = 'setup';
  dashboardEffect('A successful initial selection/class change', scope)();
  assert.equal(route, 'home', 'a class change while editing returns to landing');
  assert.equal(resume, true);
  dashboardEffect('const restoreSavedRoute', { ...scope, landingRequest: 0, selectedCar: 'Dwarf Cars', readSavedDashboardRoute: () => null })();
  assert.equal(route, 'home', 'configured returning user without an intentional recent route enters home');
  const onNew = componentFunction('SetupDashboard.tsx', 'handleNewSetupClick', { workspaceHasData: () => false, savedMeta: {}, setDeletedSessionSlots() {}, setAddedSessionSlots() {}, setActiveView: value => { route = value; } });
  let view;
  await act(async () => { view = create(React.createElement(Home, { selectedCar: 'Shifter Kart', onChangeClass() {}, onAction: action => { assert.equal(action, 'new-setup'); onNew(); } })); });
  await click(view.root, 'New Setup');
  assert.equal(route, 'setup');
  // Existing intentional resume remains available outside class selection.
  dashboardEffect('const restoreSavedRoute', { ...scope, landingRequest: 0, selectedCar: 'Dwarf Cars', activeTab: 'base', ALL_SLOTS: ['base'], deletedSessionSlots: {}, orderedSessions: ['base'], setups: {}, tabHasData: () => false })();
  assert.equal(route, 'setup');
  await act(async () => view.unmount());
});

test('class selection cannot autosave a restored draft before an explicit editor action', async () => {
  let intervalCallback;
  let saves = 0;
  const scope = { user: { id: 'new-id' }, landingRequest: 1, activeView: 'home', savedMeta: { name: 'Restored draft' }, AUTOSAVE_MS: 300000,
    setInterval: callback => { intervalCallback = callback; return 1; }, clearInterval() {}, performSave: async () => { saves++; return true; }, setLastAutoSave() {} };
  dashboardEffect('landingRequest > 0 && activeView', scope)();
  assert.equal(intervalCallback, undefined);
  assert.equal(saves, 0);
  dashboardEffect('landingRequest > 0 && activeView', { ...scope, activeView: 'setup' })();
  intervalCallback();
  await Promise.resolve();
  assert.equal(saves, 1, 'explicit editor action retains existing named-file autosave');
});

const pavementClasses = ['Legends', 'Pavement Late Model', 'Stock Car / ARCA', 'Pavement Modified', 'Street Stock / Sportsman', 'Mini Stock / Compact'];
for (const car of pavementClasses) {
  test('pavement class selection: ' + car + ' initializes into landing without opening a form', async () => {
    reset({ access: experiment, user: { id: 'test-id', user_metadata: { onboarding_completed: true } } });
    const view = await mount();
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith('Pavement Oval -')).props.onClick());
    await act(async () => buttons(view.root).find(b => b.props['aria-label']?.startsWith(library.setupClassLabel(car) + ' -')).props.onClick());
    await click(view.root, 'Continue Free');
    assert.ok(landing(view.root));
    assert.equal(view.root.findAllByType(Chassis).length, 0);
    assert.deepEqual(fixture.initializations, [car]);
    await act(async () => view.unmount());
  });

  test('mounted ' + car + ': native corners, editable sections, weight display and real base/race serializer round trips', async () => {
    reset({ access: experiment });
    setCachedBetaAccess(experiment);
    const save = componentFunction('CreateBaseSetupView.tsx', 'buildPayload');
    const reopen = componentFunction('CreateBaseSetupView.tsx', 'loadTemplateIntoState');
    const race = componentFunction('SetupDashboard.tsx', 'buildPayload');
    let values = { raceClass: car, setup_name: 'Pavement baseline' };
    let view;
    const onChange = (key, value) => { values = { ...values, [key]: value }; view.update(React.createElement(Chassis, { raceClass: car, data: values, customFields: [], onChange })); };
    const field = key => view.root.find(n => ['input', 'select'].includes(n.type) && n.props.id?.endsWith('-' + key));
    const enter = async (key, value) => act(async () => field(key).props.onChange({ target: { value } }));
    try {
      await act(async () => { view = create(React.createElement(Chassis, { raceClass: car, data: values, customFields: [], onChange })); });
      for (const section of ['General Chassis', 'Four Corners', 'Front', 'Rear-End & Drivetrain']) assert.ok(heading(view.root, section));
      for (const legend of ['Left Front (LF)', 'Right Front (RF)', 'Left Rear (LR)', 'Right Rear (RR)']) assert.ok(view.root.findAllByType('legend').some(n => text(n) === legend));
      assert.equal(field('total_weight').props.readOnly, false);
      await enter('total_weight', '1500');
      const representative = {
        [car === 'Legends' ? 'engine_rpm' : car === 'Mini Stock / Compact' ? 'transmission_gear' : 'final_drive']: car === 'Mini Stock / Compact' ? '4th' : '7500',
        lf_cold_pressure: '17.5', lf_camber: '-1.5',
        [car === 'Pavement Modified' || car === 'Street Stock / Sportsman' ? 'pinion_angle' : car === 'Mini Stock / Compact' ? 'lr_toe' : 'rear_steer']: '-0.25',
        front_toe: '1/8', front_toe_direction: 'in',
        lf_corner_weight: '500', rf_corner_weight: '520', lr_corner_weight: '580', rr_corner_weight: '400',
      };
      for (const [key, value] of Object.entries(representative)) await enter(key, value);
      assert.equal(field('total_weight').props.value, '2000');
      assert.equal(field('total_weight').props.readOnly, true);
      assert.equal(field('cross_weight').props.value, '55');
      let row = JSON.parse(JSON.stringify(save(values)));
      assert.equal(row.race_class, car);
      await act(async () => view.unmount()); // leave the setup
      values = reopen(row);
      await act(async () => { view = create(React.createElement(Chassis, { raceClass: car, data: values, customFields: [], onChange })); });
      for (const [key, value] of Object.entries(representative)) assert.equal(field(key).props.value, value, key + ' reopened');
      await enter('lf_cold_pressure', '18.25');
      row = JSON.parse(JSON.stringify(save(values)));
      const copy = save({ ...reopen(row), setup_name: 'Renamed pavement copy' });
      assert.equal(copy.setup_name, 'Renamed pavement copy');
      assert.equal(copy.race_class, car);
      assert.equal(reopen(copy).lf_cold_pressure, '18.25');
      assert.equal(reopen(copy).total_weight, '2000');
      const raceRow = race(reopen(copy), 'base', 'Pavement race');
      assert.equal(raceRow.race_class, car);
      assert.equal(reopen(raceRow).lf_cold_pressure, '18.25');
    } finally { clearCachedBetaAccess(); await act(async () => view?.unmount()); }
  });
}

for (const step of ['discipline', 'vehicle', 'plan']) {
  test('Sign Out from ' + step + ' retries safely and returns to login without saving', async () => {
    reset({ logoutError: true, progress: {
      onboarding_step: step,
      onboarding_discipline: step === 'discipline' ? null : 'road_course',
      onboarding_race_class: step === 'plan' ? 'road_gt3' : null,
    } });
    let view;
    await act(async () => { view = create(React.createElement(App, { signInAfterSignOut: true })); });
    await click(view.root, 'End splash');
    assert.equal(view.root.findByType(Selection).findByProps({ 'aria-current': 'step' }).props['aria-label'].split(':')[0], 'Step ' + ({ discipline: 1, vehicle: 2, plan: 3 })[step]);
    await click(view.root, 'Sign Out');
    assert.ok(text(view.root).includes('Couldn’t sign out'));
    fixture.logoutError = false;
    await click(view.root, 'Sign Out');
    assert.ok(heading(view.root, 'Sign In'));
    assert.deepEqual(fixture.progressWrites, []);
    assert.deepEqual(fixture.initializations, []);
    await act(async () => view.unmount());
  });
}
