
import { lazy, Suspense, useContext } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import Index from "./pages/Index";
import AppEntry from "./pages/AppEntry";
import RouteMetadata from "./components/RouteMetadata";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import Upgrade from "./pages/Upgrade";
import SubscriptionSuccess from "./pages/SubscriptionSuccess";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import DeleteAccount from "./pages/DeleteAccount";
import Support from "./pages/Support";
import SafeBackHandler from "./components/SafeBackHandler";
import AnalyticsLifecycle from './components/AnalyticsLifecycle';
import BetaRoute from "./components/BetaRoute";
import { BetaFeaturesProvider } from "./contexts/BetaFeaturesContext";
import { AppProvider } from "./contexts/AppContext";
import { BETA_FEATURES } from "./lib/betaFeatures";
import NativeUpgradeProvider from "./components/NativeUpgradeProvider";
import TestingAccountAccess from './components/TestingAccountAccess';
import { DashboardUserId } from './components/AppLayout';
import { deferredFeature } from './components/DeferredFeature';
import { useTrackTraceEnabled } from './features/track-trace/api';
import { Release2027ControlsProvider } from './hooks/useRelease2027Controls';

const OwnerAnalytics = lazy(() => import('./pages/OwnerAnalytics'));
const TrackTracePage = deferredFeature<{userId:string}>(
  () => import('./features/track-trace/TrackTracePage'), 'Track Trace'
).Component;
const ReleaseControls = import.meta.env.ONLYFAST_2027_RELEASE ? Release2027ControlsProvider : ({ children }: { children: React.ReactNode }) => <>{children}</>;

// Dashboard routes render account notices below their shared header.
function OutsideDashboardNotices() {
  const { pathname } = useLocation();
  return /^\/(app|account|track-trace)\/?$/i.test(pathname) ? null : <TestingAccountAccess />;
}

function AuthorizedTrackTracePage() {
  const userId = useContext(DashboardUserId);
  const enabled = useTrackTraceEnabled(userId);
  if (!userId || !enabled) return (
    <section className="mx-auto max-w-lg p-5" role="status">
      <h1 className="text-xl font-semibold">Track Trace</h1>
      <p className="my-3">Track Trace isn’t available yet. Check your connection and try again.</p>
      <button className="min-h-11 rounded-lg bg-[#007DAE] px-4 text-white" onClick={() => window.location.reload()}>Reload</button>
      <Link className="ml-4 underline" to="/app">Back to OnlyFast</Link>
    </section>
  );
  return <TrackTracePage key={userId} userId={userId} />;
}

const queryClient = new QueryClient();
const OnboardingPreview = import.meta.env.DEV ? lazy(() => import("./pages/OnboardingPreview")) : null;
const RookieAdSlotPreview = import.meta.env.DEV ? lazy(() => import("./pages/RookieAdSlotPreview")) : null;
const NativeSubscriptionTest = import.meta.env.MODE === 'native-sandbox'
  ? lazy(() => import("./pages/NativeSubscriptionTest")) : null;

const App = () => (
  <ThemeProvider defaultTheme="light">
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <BetaFeaturesProvider>
            <AppProvider>
            <ReleaseControls>
            <NativeUpgradeProvider>
            <SafeBackHandler />
            <AnalyticsLifecycle />
            <OutsideDashboardNotices />
            <RouteMetadata />
            <Routes>
              {OnboardingPreview && <Route path="/onboarding-showcase" element={<Suspense fallback={<div aria-busy="true" />}><OnboardingPreview /></Suspense>} />}
              {(import.meta.env.ONLYFAST_2027_PREVIEW || import.meta.env.ONLYFAST_2027_RELEASE) && <Route path="/track-trace" element={<AppEntry><AuthorizedTrackTracePage /></AppEntry>} />}
              <Route path="/" element={<AppEntry />} />
              <Route path="/app" element={<AppEntry />} />
              <Route path="/login" element={<AppEntry />} />
              <Route path="/owner-analytics" element={<Suspense fallback={<div role="status">Loading…</div>}><OwnerAnalytics /></Suspense>} />
              <Route path="/account" element={<Index />} />
              <Route path="/upgrade" element={<Upgrade />} />
              <Route path="/pricing" element={<Upgrade />} />
              <Route path="/checkout" element={<Upgrade />} />
              <Route path="/subscription/success" element={<SubscriptionSuccess />} />
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/terms-of-service" element={<TermsOfService />} />
              <Route path="/delete-account" element={<DeleteAccount />} />
              <Route path="/support" element={<Support />} />
              {NativeSubscriptionTest && <Route path="/native-subscription-test" element={
                <Suspense fallback={<div aria-busy="true" />}><NativeSubscriptionTest /></Suspense>
              } />}
              {OnboardingPreview && <Route
                path="/onboarding-preview"
                element={
                  <BetaRoute feature={BETA_FEATURES.onboardingPreviewRoute}>
                    <Suspense fallback={<div className="min-h-screen bg-[#F5F5F7]" aria-busy="true" />}>
                      <OnboardingPreview />
                    </Suspense>
                  </BetaRoute>
                }
              />}
              {RookieAdSlotPreview && <Route
                path="/rookie-ad-slot-preview"
                element={
                  <BetaRoute feature={BETA_FEATURES.rookieAdSlotPreviewRoute}>
                    <Suspense fallback={<div className="min-h-screen bg-[#F5F5F7]" aria-busy="true" />}>
                      <RookieAdSlotPreview />
                    </Suspense>
                  </BetaRoute>
                }
              />}
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </NativeUpgradeProvider>
            </ReleaseControls>
            </AppProvider>
          </BetaFeaturesProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
