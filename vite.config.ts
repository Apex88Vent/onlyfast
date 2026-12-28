import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'marketing-2027-review' && process.env.VERCEL_ENV === 'production') {
    throw new Error('The 2027 marketing review requires a protected Preview deployment.');
  }
  const phase2027 = mode === 'onlyfast-2027' || process.env.VERCEL_GIT_COMMIT_REF === 'develop/onlyfast-2027';
  const release2027 = process.env.ONLYFAST_2027_RELEASE_CANDIDATE === 'true';
  const productionUrl = 'https://thpyjvwtfvfxiufchrxn.supabase.co';
  const publicEnv = loadEnv(mode, __dirname, 'VITE_');
  const releaseKey = publicEnv.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (release2027 && (phase2027 || mode !== 'production' || process.env.VERCEL_ENV !== 'production' ||
      publicEnv.VITE_ONLYFAST_2027_APP === 'true' || publicEnv.VITE_ONLYFAST_2027_ACCOUNT_BETA === 'true' ||
      publicEnv.VITE_ONLYFAST_2027_AGENCY_BETA === 'true' || process.env.ONLYFAST_2027_NATIVE_QA_PLATFORM ||
      (publicEnv.VITE_SUPABASE_URL || process.env.SUPABASE_URL) !== productionUrl ||
      !/^sb_publishable_[\w-]+$/.test(releaseKey || ''))) {
    throw new Error('OnlyFast 2027 release requires the production Supabase project and its public key, with all QA modes disabled.');
  }
  if (phase2027 && process.env.VERCEL_ENV === 'production') throw new Error('OnlyFast 2027 isolated Preview is preview-only. Use the production release candidate configuration.');
  if (process.env.VERCEL_ENV === 'production') {
    for (const name of ['VITE_SUPABASE_URL', 'VITE_database_URL']) {
      if (publicEnv[name] && publicEnv[name] !== productionUrl) {
        throw new Error(`${name} must use the OnlyFast production Supabase project.`);
      }
    }
  }
  const testingApp = phase2027 && process.env.VITE_ONLYFAST_2027_APP === 'true';
  const accountBeta = testingApp && process.env.VITE_ONLYFAST_2027_ACCOUNT_BETA === 'true';
  const agencyBeta = testingApp && process.env.VITE_ONLYFAST_2027_AGENCY_BETA === 'true';
  if (agencyBeta && accountBeta) throw new Error('Select exactly one OnlyFast 2027 beta login.');
  if (testingApp && (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'develop/onlyfast-2027')) {
    throw new Error('OnlyFast 2027 activation requires the exact isolated Preview branch.');
  }
  const nativeQaPlatform = process.env.ONLYFAST_2027_NATIVE_QA_PLATFORM || '';
  const nativeQaOrigin = nativeQaPlatform ? process.env.ONLYFAST_2027_NATIVE_QA_ORIGIN || '' : '';
  const nativeQaKey = nativeQaPlatform ? process.env.ONLYFAST_2027_NATIVE_QA_REVENUECAT_KEY || '' : '';
  if (nativeQaPlatform) {
    if (!testingApp || accountBeta || agencyBeta || !['ios', 'android'].includes(nativeQaPlatform)) {
      throw new Error('Native subscription QA requires the isolated non-agency Preview and one explicit platform.');
    }
    const origin = URL.canParse(nativeQaOrigin) ? new URL(nativeQaOrigin) : null;
    if (!origin || origin.origin !== nativeQaOrigin || origin.protocol !== 'https:' ||
        /(?:^|\.)onlyfast\.app$|^onlyfast-agency-beta\.vercel\.app$/i.test(origin.hostname)) {
      throw new Error('Native subscription QA requires a dedicated HTTPS origin.');
    }
    if (!(nativeQaPlatform === 'ios' ? /^appl_\w+$/ : /^goog_\w+$/).test(nativeQaKey)) {
      throw new Error('Native subscription QA requires the public RevenueCat key for its selected store.');
    }
  }
  return ({
  // Explicitly pin the project root and HTML entry so Rollup never gets
  // confused about where index.html lives or how to resolve "/src/main.tsx".
  // This avoids the intermittent Vercel build error:
  //   "[vite]: Rollup failed to resolve import '/src/main.tsx' from index.html"
  root: __dirname,
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    ...(!phase2027 && mode === 'production' ? [{
      name: 'onlyfast-production-entry',
      transformIndexHtml: {
        order: 'pre' as const,
        handler: (html: string) => html.replace('./src/main.tsx', './src/productionEntry.tsx'),
      },
    }] : []),
    ...((agencyBeta || mode === 'marketing-2027-review') ? [{
      name: 'onlyfast-agency-noindex',
      transformIndexHtml: (html: string) => html.replace(
        '<meta name="robots" content="index, follow" />',
        '<meta name="robots" content="noindex, nofollow" />',
      ),
    }] : []),
  ],
  define: {
    'import.meta.env.ONLYFAST_BUILD_VERSION': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || process.env.ONLYFAST_BUILD_VERSION || 'local'),
    // Vite PROD alone is also true in preview builds. Never use it alone to
    // authorize live ads, and never trust a URL/localStorage mode override.
    'import.meta.env.ONLYFAST_2027_PREVIEW': JSON.stringify(phase2027),
    'import.meta.env.ONLYFAST_2027_RELEASE': JSON.stringify(release2027),
    ...(release2027 ? {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(productionUrl),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(releaseKey),
    } : {}),
    'import.meta.env.ONLYFAST_2027_APP': JSON.stringify(testingApp),
    'import.meta.env.ONLYFAST_2027_ACCOUNT_BETA': JSON.stringify(accountBeta),
    'import.meta.env.ONLYFAST_2027_AGENCY_BETA': JSON.stringify(agencyBeta),
    'import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM': JSON.stringify(nativeQaPlatform),
    'import.meta.env.ONLYFAST_2027_NATIVE_QA_ORIGIN': JSON.stringify(nativeQaOrigin),
    'import.meta.env.ONLYFAST_2027_NATIVE_QA_REVENUECAT_KEY': JSON.stringify(nativeQaKey),
    'import.meta.env.ONLYFAST_DEPLOYMENT_BRANCH': JSON.stringify(process.env.VERCEL_GIT_COMMIT_REF || ''),
    'import.meta.env.ONLYFAST_DEPLOYMENT_TARGET': JSON.stringify(process.env.VERCEL_ENV || 'local'),
    ...(phase2027 ? {
      'import.meta.env.VITE_REVENUECAT_ENABLED': JSON.stringify('false'),
      'import.meta.env.VITE_REVENUECAT_ANDROID_ENABLED': JSON.stringify('false'),
      'import.meta.env.VITE_REVENUECAT_IOS_ENABLED': JSON.stringify('false'),
      'import.meta.env.VITE_REVENUECAT_ANDROID_API_KEY': JSON.stringify(''),
      'import.meta.env.VITE_REVENUECAT_IOS_API_KEY': JSON.stringify(''),
      'import.meta.env.VITE_MEDIAN_ADMOB_ENABLED': JSON.stringify('false'),
      'import.meta.env.VITE_HIDE_EXTERNAL_PAYMENTS': JSON.stringify('true'),
    } : {}),
    'import.meta.env.ONLYFAST_ADS_DEPLOYMENT': JSON.stringify(process.env.VERCEL_ENV || 'local'),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: mode === 'native-sandbox' ? 'dist-native-sandbox' : 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
      },
    },
  },
});
});
