import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2';
import { Client } from 'npm:@modelcontextprotocol/sdk@1.32.0/client/index.js';
import { StreamableHTTPClientTransport } from 'npm:@modelcontextprotocol/sdk@1.32.0/client/streamableHttp.js';
import { authorizationMatches } from '../_shared/revenuecat.ts';
import { PRODUCTION_BILLING_URL } from '../_shared/billing2027-production.ts';
import {
  januaryOffering, launchProducts, legacyOffering, LaunchFailure, requireLaunch, runJanuaryActivation,
  verifyLaunchStoreProduct, type LaunchLease, type LaunchNotice, type LaunchPhase, type LaunchStep, type StoreState,
} from '../_shared/billing2027-launch.ts';

const project = 'proj79983fe3';
const appleApp = 'app82192c9834';
const playApp = 'appd348665a60';
const legacyId = 'ofrng35794ca3b5';
const januaryId = 'ofrng8a104c3869';
const functions = PRODUCTION_BILLING_URL + '/functions/v1/';
const defaultDeployment = '52608d487295a16e9de4bf1f63c7e77201b7a677';
const legacySkus = ['app.onlyfast.pro.monthly', 'pro:pro'] as const;
const env = (name: string) => Deno.env.get(name);
const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };

async function request(url: string, code: string, init: RequestInit = {}, timeout = 10_000) {
  try {
    return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new LaunchFailure(code + '_UNREACHABLE');
  }
}

async function body<T>(response: Response, code: string): Promise<T> {
  requireLaunch(response.ok, code + '_HTTP_' + response.status);
  try {
    return await response.json() as T;
  } catch {
    throw new LaunchFailure(code + '_INVALID_JSON');
  }
}

type List<T> = { items: T[]; next_page?: string | null };
type RCProduct = { id: string; app_id: string; store_identifier: string };
type RCPackage = { lookup_key: string; products: List<{ product: RCProduct }> };
type Offering = { id: string; lookup_key: string; is_current: boolean; packages: List<RCPackage> };
type Webhook = { app_id: string | null; environment: string; status: string; url: string; event_types: string[] | null };
type RegistryItem = { product_id: string; app_id: string; interval: string; entitlement: string; enabled: boolean; legacy: boolean };
type DatabaseState = {
  phase: LaunchPhase;
  controls: Record<string, boolean>;
  legacyNativeAccounts: string[];
  rookieCount: number;
  rookieCaptureConfirmed: boolean;
  grandfathering: Record<string, number>;
  trackTraceRpc: boolean;
  setupAssist: boolean;
};

function list<T>(data: List<T>) {
  requireLaunch(Array.isArray(data?.items) && !data.next_page, 'UNEXPECTED_REVENUECAT_PAGINATION');
  return data.items;
}

function revenueCat(key: string) {
  const api = 'https://api.revenuecat.com/v2/projects/' + project;
  const call = async <T>(path: string, init: RequestInit = {}) =>
    body<T>(await request(api + path, 'REVENUECAT', {
      ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    }), 'REVENUECAT');
  const getOfferings = () => call<List<Offering>>('/offerings?limit=100&expand=items.package&expand=items.package.product').then(list);
  const current = async () => {
    const current = (await getOfferings()).filter(offering => offering.is_current);
    requireLaunch(current.length === 1 && [legacyId, januaryId].includes(current[0].id), 'UNEXPECTED_REVENUECAT_DEFAULT');
    return current[0].lookup_key;
  };
  return { call, current, getOfferings, setJanuaryOffering: async () => {
    // Re-read before writing so a lost response can safely resume on the next run.
    const existing = await current();
    if (existing === januaryOffering) return;
    requireLaunch(existing === legacyOffering, 'UNEXPECTED_REVENUECAT_DEFAULT');
    await call('/offerings/' + januaryId, { method: 'POST', body: JSON.stringify({ is_current: true }) });
  } };
}

async function verifyProducts(
  rc: ReturnType<typeof revenueCat>, key: string, registry: RegistryItem[], now: number,
) {
  const [offerings, entitlements, delivery] = await Promise.all([
    rc.getOfferings(),
    rc.call<List<{ id: string; lookup_key: string }>>('/entitlements?limit=100').then(list),
    rc.call<List<Webhook>>('/integrations/webhooks?limit=100').then(list),
  ]);
  const desired = offerings.find(item => item.id === januaryId && item.lookup_key === januaryOffering);
  requireLaunch(desired && list(desired.packages).length === 4, 'MISSING_JANUARY_PACKAGES');
  const expectedEntitlements = await Promise.all(entitlements.map(async item => [
    item.lookup_key, list(await rc.call<List<RCProduct>>('/entitlements/' + item.id + '/products?limit=100')),
  ] as const));
  const routes = delivery.filter(hook => hook.status === 'active' && hook.environment === 'production');
  for (const [app, url] of [[appleApp, functions + 'billing-2027-revenuecat-webhook'],
    [playApp, functions + 'billing-2027-revenuecat-webhook?onlyfast_store=android']]) {
    requireLaunch(routes.some(hook => hook.app_id === app && hook.url === url &&
      ['initial_purchase', 'renewal', 'product_change', 'expiration', 'billing_issue'].every(
        event => hook.event_types == null || hook.event_types.includes(event))),
    'PRODUCTION_RECEIPT_ROUTE_' + (app === appleApp ? 'APPLE' : 'PLAY'));
  }
  requireLaunch(routes.some(hook => hook.app_id === null && hook.url === functions + 'revenuecat-webhook'), 'LEGACY_WEBHOOK_MISSING');

  const mcp = new Client({ name: 'OnlyFast billing readiness', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('https://mcp.revenuecat.ai/mcp'), {
    requestInit: { headers: { Authorization: 'Bearer ' + key }, redirect: 'error' },
  });
  try {
    await mcp.connect(transport, { timeout: 8_000 });
    let cursor: string | undefined;
    let storeTool: { name: string } | undefined;
    do {
      const page = await mcp.listTools(cursor ? { cursor } : undefined, { timeout: 8_000 });
      storeTool = page.tools.find((tool: { name: string }) =>
        ['get-product-store-state', 'get_product_store_state'].includes(tool.name));
      cursor = page.nextCursor;
    } while (!storeTool && cursor);
    requireLaunch(storeTool, 'REVENUECAT_STORE_TOOL_UNAVAILABLE');
    async function getState(item: RCProduct) {
      const reply = await mcp.callTool({ name: storeTool!.name, arguments: {
        project_id: project, product_id: item.id, refresh: true,
      } }, undefined, { timeout: 12_000 });
      requireLaunch(!reply.isError, 'REVENUECAT_STORE_STATE_FAILED');
      if (reply.structuredContent) return reply.structuredContent as unknown as StoreState;
      const content = 'content' in reply && Array.isArray(reply.content)
        ? reply.content.find((item: { type: string }) => item.type === 'text') : null;
      requireLaunch(content?.type === 'text', 'REVENUECAT_STORE_STATE_EMPTY');
      return JSON.parse(content.text) as StoreState;
    }
    await Promise.all(launchProducts.flatMap(plan => [
      [appleApp, plan.ios, 'app_store'], [playApp, plan.android, 'play_store'],
    ].map(async ([app, sku, store]) => {
      const found = list(desired.packages).find(item => item.lookup_key === plan.plan);
      const products = found && list(found.products).map(association => association.product);
      const registered = products?.find(product => product?.app_id === app && product.store_identifier === sku);
      requireLaunch(registered && products?.length === 2, 'PACKAGE_MAPPING_' + catalogCode(sku));
      requireLaunch(registry.some(item => item.enabled && !item.legacy && item.product_id === sku &&
        item.app_id === app && item.interval === (plan.annual ? 'year' : 'month') &&
        item.entitlement === plan.entitlement), 'LEDGER_MAPPING_' + catalogCode(sku));
      requireLaunch(expectedEntitlements.filter(([, products]) => products.some(item => item.id === registered.id))
        .map(([name]) => name).join(',') === plan.entitlement, 'ENTITLEMENT_MAPPING_' + catalogCode(sku));
      const state = await getState(registered);
      verifyLaunchStoreProduct(state, plan, store as StoreState['store'], Math.max(now, Date.now()), sku);
      if (sku === 'app.onlyfast.2027.pro_monthly') {
        const offers = state.store_state as { offer_codes?: Record<string, unknown> };
        requireLaunch(offers.offer_codes && 'TULSA2027' in offers.offer_codes, 'APPLE_TULSA2027_MISSING');
      }
    })));
    const legacy = offerings.find(item => item.id === legacyId && item.lookup_key === legacyOffering);
    requireLaunch(legacy, 'LEGACY_OFFERING_MISSING');
    const pro = list(legacy.packages).find(item => item.lookup_key === '$rc_monthly');
    requireLaunch(pro, 'LEGACY_PRO_MISSING');
    await Promise.all(legacySkus.map(async (sku, index) => {
      const registered = list(pro.products).find(item => item.product.store_identifier === sku)?.product;
      requireLaunch(registered, 'LEGACY_PRO_MAPPING_' + catalogCode(sku));
      const state = await getState(registered);
      const usd = state.common.pricing?.territory_prices?.US ?? state.common.pricing?.territory_prices?.USA;
      requireLaunch(state.store_status.status === 'ok' && usd?.currency === 'USD' &&
        usd.amount_micros === (index === 0 ? 5000000 : 4990000), 'LEGACY_PRO_PRICE_' + catalogCode(sku));
    }));
  } finally {
    await mcp.close().catch(() => {});
  }
}

const catalogCode = (sku: string) => sku.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();

async function testReceiptRoutes() {
  const config = env('BILLING2027_PRODUCTION_REVENUECAT_WEBHOOK_AUTHORIZATION');
  requireLaunch(config, 'PRODUCTION_WEBHOOK_AUTHORIZATION_MISSING');
  await Promise.all(['', '?onlyfast_store=android'].map(async (query, index) => {
    const name = index ? 'PLAY' : 'APPLE';
    // This is the handler's explicit no-ledger TEST branch, with no subscriber or receipt.
    const response = await request(functions + 'billing-2027-revenuecat-webhook' + query, 'RECEIPT_PROBE_' + name, {
      method: 'POST', headers: { Authorization: config, 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_version: '1.0', event: {
        id: 'onlyfast-january-readiness-' + name + '-' + crypto.randomUUID(),
        type: 'TEST', event_timestamp_ms: Date.now(),
      } }),
    });
    const result = await body<{ received: boolean }>(response, 'RECEIPT_PROBE_' + name);
    requireLaunch(result.received === true, 'RECEIPT_PROBE_' + name + '_FAILED');
  }));
}

async function sendNotice(event: LaunchNotice | 'test', data: Record<string, unknown>) {
  const key = env('BILLING2027_LAUNCH_RESEND_API_KEY');
  const from = env('BILLING2027_LAUNCH_RESEND_FROM');
  requireLaunch(key && from, 'RESEND_NOT_CONFIGURED');
  const cause = typeof data.code === 'string' ? data.code : '';
  const response = await request('https://api.resend.com/emails', 'RESEND', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
      'Idempotency-Key': 'onlyfast-2027/' + event + (cause ? '/' + cause : '') },
    body: JSON.stringify({ from, to: ['admin@onlyfast.app'], subject: 'OnlyFast January 2027 · ' + event,
      text: JSON.stringify(data, null, 2) }),
  });
  await body(response, 'RESEND');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405 });
  if (env('SUPABASE_URL') !== PRODUCTION_BILLING_URL ||
    !authorizationMatches(req.headers.get('Authorization') || '', env('BILLING2027_LAUNCH_AUTHORIZATION') || '')) {
    return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  try {
    const { mode } = await req.json();
    requireLaunch(['preflight', 'catalog-preflight', 'prelaunch-reconcile', 'scheduled',
      'test-notification', 'install-scheduler-key'].includes(mode), 'INVALID_LAUNCH_MODE');
    if (mode === 'test-notification') {
      await sendNotice('test', { message: 'OnlyFast launch email delivery test. No release or billing setting was changed.' });
      return Response.json({ sent: true });
    }
    const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
    const rcKey = env('BILLING2027_LAUNCH_REVENUECAT_V2_KEY');
    requireLaunch(serviceKey && rcKey, 'LAUNCH_CREDENTIALS_MISSING');
    const client = createClient(PRODUCTION_BILLING_URL, serviceKey, clientOptions);
    const rc = revenueCat(rcKey);
    const rpc = async <T>(step: string, token?: string, code?: string) => {
      const result = await client.rpc('billing2027_launch_worker', { p_step: step, p_token: token, p_code: code });
      requireLaunch(!result.error, 'LAUNCH_DATABASE_' + step.toUpperCase());
      return result.data as T;
    };
    if (mode === 'install-scheduler-key') {
      await rpc('install-scheduler-key', undefined, env('BILLING2027_LAUNCH_AUTHORIZATION'));
      return Response.json({ installed: true });
    }
    if (mode === 'catalog-preflight') {
      const registry = await client.rpc('billing2027_registry');
      requireLaunch(!registry.error && Array.isArray(registry.data), 'REGISTRY_UNAVAILABLE');
      await testReceiptRoutes();
      await verifyProducts(rc, rcKey, registry.data as RegistryItem[], Date.now());
      requireLaunch(await rc.current() === legacyOffering, 'PRELAUNCH_OFFERING_NOT_LEGACY');
      return Response.json({ catalogVerified: true, legacyCurrent: true, receiptTestAcknowledged: true });
    }
    async function verify(phase: LaunchPhase, now: number) {
      // The launch version is configured only after both console rollouts are verified.
      requireLaunch(env('BILLING2027_LAUNCH_ANDROID_BUILD') === '73', 'ANDROID_DISTRIBUTION_UNCONFIRMED');
      const state = await rpc<DatabaseState>('inspect');
      requireLaunch(state.controls.ingestion && state.trackTraceRpc && state.setupAssist, 'PRODUCTION_POLICY_UNAVAILABLE');
      if (mode === 'scheduled') requireLaunch(state.rookieCaptureConfirmed, 'FINAL_ROOKIE_CAPTURE_UNCONFIRMED');
      if (phase === 'live') requireLaunch(state.controls.offering_selection && state.controls.new_product_ingestion &&
        state.controls.onboarding && state.controls.entitlement_enforcement && state.controls.track_trace &&
        state.controls.purchase_ui, 'LIVE_CONTROLS_DRIFT');
      const expected = env('BILLING2027_LAUNCH_DEPLOYMENT_SHA') || defaultDeployment;
      const results = await Promise.all([
        request('https://onlyfast.app/app', 'PUBLIC_APPLICATION'),
        request('https://itunes.apple.com/lookup?id=6792149373&country=us', 'APPLE_RELEASE'),
        client.rpc('billing2027_registry'), testReceiptRoutes(),
      ]);
      const [web, apple, registry] = results;
      requireLaunch(!registry.error && Array.isArray(registry.data), 'REGISTRY_UNAVAILABLE');
      requireLaunch(web.ok, 'PUBLIC_APPLICATION_UNAVAILABLE');
      const entry = (await web.text()).match(/\/assets\/main-[A-Za-z0-9_-]+\.js/)?.[0];
      requireLaunch(entry, 'PUBLIC_APPLICATION_ENTRY_UNAVAILABLE');
      const asset = await request('https://onlyfast.app' + entry, 'PUBLIC_APPLICATION_ASSET');
      requireLaunch(asset.ok && (await asset.text()).includes(expected), 'PRODUCTION_COMMIT_MISMATCH');
      const ios = await body<{ results: { version: string; bundleId: string }[] }>(apple, 'APPLE_RELEASE');
      requireLaunch(ios.results.some(item => item.version === '1.0.3' && item.bundleId === 'app.onlyfast'), 'APPLE_RELEASE_NOT_VISIBLE');
      await verifyProducts(rc, rcKey!, registry.data as RegistryItem[], now);
      if (mode === 'prelaunch-reconcile' || mode === 'scheduled' && phase !== 'live') {
        const header = env('BILLING2027_PRODUCTION_RECONCILE_AUTHORIZATION');
        requireLaunch(header && state.legacyNativeAccounts.length <= 30, 'LEGACY_RECONCILIATION_NOT_READY');
        // Cap concurrency against the existing subscriber read endpoint.
        for (let offset = 0; offset < state.legacyNativeAccounts.length; offset += 6) {
          await Promise.all(state.legacyNativeAccounts.slice(offset, offset + 6).map(async id => {
            const response = await request(functions + 'billing-2027-reconcile', 'LEGACY_RECONCILE', {
              method: 'POST', headers: { Authorization: header, 'Content-Type': 'application/json' },
              body: JSON.stringify({ provider: 'revenuecat', user_id: id }),
            }, 13_000);
            const result = await body<{ reconciled: boolean }>(response, 'LEGACY_RECONCILE');
            requireLaunch(result.reconciled, 'LEGACY_RECONCILIATION_NOT_CONFIRMED');
          }));
        }
      }
      return {
        commit: expected, iOS: '1.0.3 visible on the US App Store', android: '73 published in Play Console',
        controls: state.controls, mappedCatalog: 'Four products verified on each store',
        rookieEligibleAccounts: state.rookieCount, grandfathering: state.grandfathering,
        legacyNativeAccounts: state.legacyNativeAccounts.length, setupAssist: 'Production policy present',
        trackTrace: 'Production policy present', receiptPaths: 'Authenticated TEST acknowledged by both production paths',
        deviceAcceptance: 'First real purchase and physical-device checks are separate',
      };
    }
    if (mode === 'prelaunch-reconcile') {
      const now = Date.now();
      requireLaunch(now >= Date.parse('2027-01-01T07:30:00Z') && now < Date.parse('2027-01-01T08:00:00Z'),
        'OUTSIDE_PRELAUNCH_RECONCILIATION_WINDOW');
      try {
        const report = await verify('pending', now);
        await sendNotice('preflight', report).catch(() => console.error('NOTIFICATION_FAILED_PREFLIGHT'));
        return Response.json({ reconciled: true });
      } catch (error) {
        const code = error instanceof LaunchFailure ? error.code : 'PRELAUNCH_RECONCILIATION_FAILED';
        await sendNotice('failed', { code, purchaseUi: false }).catch(() => console.error('NOTIFICATION_FAILED_PREFLIGHT'));
        throw error;
      }
    }
    const output = await runJanuaryActivation({
      acquire: () => rpc<LaunchLease | null>('acquire', crypto.randomUUID()),
      change: async (step: LaunchStep, token: string, code?: string) => { await rpc(step, token, code); },
      verify, getOffering: rc.current, setJanuaryOffering: rc.setJanuaryOffering,
      verifyActivation: async () => {
        const after = await rpc<DatabaseState>('inspect');
        requireLaunch(after.phase === 'live' && ['january_activation', 'new_product_ingestion', 'ingestion',
          'offering_selection', 'onboarding', 'entitlement_enforcement', 'track_trace', 'purchase_ui']
          .every(control => after.controls[control]), 'ACTIVATION_READBACK_FAILED');
        return { controls: after.controls };
      },
      notify: sendNotice,
      log: code => console.error(code),
    }, mode);
    return Response.json(output, { status: output.status === 'failed' ? 503 : 200 });
  } catch (error) {
    const code = error instanceof LaunchFailure ? error.code : 'UNEXPECTED_LAUNCH_HANDLER_ERROR';
    console.error(code);
    return Response.json({ error: code }, { status: 503 });
  }
});
