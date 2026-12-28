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
const defaultDeployment = 'fc12f55e46a1b41ba6bcd3752c240186ca34eb8a';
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
      if (sku === 'app.onlyfast.2027.pro_monthly' && now < Date.parse('2027-02-01T08:00:00Z')) {
        const offers = state.store_state as { offer_codes?: Record<string, { active:boolean;duration:string;number_of_periods:number;offer_mode:string;customer_eligibilities:string[];offer_eligibility:string;auto_renew_enabled:boolean }> };
        const t = offers.offer_codes?.TULSA2027;
        requireLaunch(t?.active && t.duration==='P1M' && t.number_of_periods===1 && t.offer_mode==='FREE_TRIAL' &&
          t.customer_eligibilities.join(',')==='NEW' && t.auto_renew_enabled && t.offer_eligibility==='REPLACE_INTRO_OFFERS', 'APPLE_TULSA2027_MISSING');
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

const hosted = [{"file":"ads.txt","sha256":"4a42fa69461fe8178844028a3af2f89d746ae0130595af988050f3918e9807fc","bytes":59},{"file":"app-ads.txt","sha256":"4a42fa69461fe8178844028a3af2f89d746ae0130595af988050f3918e9807fc","bytes":59},{"file":"assets/HandlingFeedback-DrWwqjS-.js","sha256":"50b1d72b802371e14921589f4746ebb81e1bb4f2f9a0423ce432bc7d9b8580fa","bytes":19972},{"file":"assets/HandlingFeedback-DsfOarHV.js","sha256":"75168e88d40265762654293ed91a81de9b5ccdbb4c1ae71a7da5a0b665c248f2","bytes":19972},{"file":"assets/RookieHouseAdContent-BdUnNv4c.js","sha256":"e49fee115ddf32eaf005bad8bbb624c942031fdcfccf0030d74b6323d13db777","bytes":26601},{"file":"assets/RookieHouseAdContent-Bem5wu_F.js","sha256":"b62e16845f631212cd0a02d7d6ff77e489e556b06a82ce2f52ac3abf971b1665","bytes":26601},{"file":"assets/ScanTimingScreen-CuP054yY.js","sha256":"ff4509a9de05699dd56eb790af1ed3fb5bd6e28a70da3ccf6864f08ed8168381","bytes":37296},{"file":"assets/ScanTimingScreen-DCHPsV5h.js","sha256":"588131de27efb4e7fb00c756a34b4e97de5ef971465b2190cbb002f7c6abc7b0","bytes":37296},{"file":"assets/SetupDashboard-8rxrSZ1w.js","sha256":"ca4f4b54a17c13e883f94df9f99a6a1e73aa934611f3135209a28452fd82ac15","bytes":296737},{"file":"assets/SetupDashboard-BcH-Rr2W.js","sha256":"ae89ba4ba301f597e337caf308c3ec5f4b0f402df54d365f783a7c20d3638e94","bytes":299351},{"file":"assets/circle-check-C7nhXXVw.js","sha256":"725e3956a2bb67f8a3d9d16ca299aa98f2f3083d553824aaf564cf486ca279b7","bytes":340},{"file":"assets/circle-check-Dj1pt4Jp.js","sha256":"de3837d145379196f920b1fa389b603b2b1f93ea5e9381e7f0ee884e5e353e07","bytes":340},{"file":"assets/main-C-h0AwlO.js","sha256":"959403ec7c1682fdfd03c5ea7608672fff88bfe7c072a4a6869251d154ae7481","bytes":912407},{"file":"assets/main-CF9ttvAY.js","sha256":"d9e7b7495ce44b83bd26201c75291e7149988523ecc9b0ce052429d98d92ec55","bytes":903729},{"file":"assets/main-CJ_3VrK6.css","sha256":"e3caa3dae1781185def729efe57ddd256b04b8aa2ebf845056a3b10d9f9466a6","bytes":156336},{"file":"assets/main-Cf1is65x.css","sha256":"aa0dee90492b2e4306b26196be0f51b06de69bea0ba502409c505c4bbe4641b7","bytes":155795},{"file":"marketing/app-store.svg","sha256":"a26fc5b38380272c92e9019a2eb8b45542a66814b3e2b203772db8904b9fb99f","bytes":10804},{"file":"marketing/christmas-video-thumbnail.jpg","sha256":"f2a70d50887580f5bf06ac8034311f5d7cd0dd33e710979cb355e27a0e2875f6","bytes":42470},{"file":"marketing/christmas/drift.svg","sha256":"f6c7a87197c3a8292b3bffeee4156f85a755b98b774be0d1872b946db7e0ec68","bytes":609},{"file":"marketing/christmas/garland.svg","sha256":"8e82ead287da7208d29878e4d7ee9d30ce47b92d08b733ba5ab76caa08452334","bytes":10097},{"file":"marketing/christmas/hat.svg","sha256":"7a6f4759737ee2cae0caee492806d9f511e9ab3a9bc34138153b3454ff1129ff","bytes":912},{"file":"marketing/christmas/snow.svg","sha256":"364923ae91349de8cb847989ed5dff796ef5757a60d197093b6943d3d9e27f75","bytes":1141},{"file":"marketing/christmas/wreath.svg","sha256":"3d844fa86c353930762497d5d42b4b7ed64f1047ad70a3569bbea8e098441926","bytes":7514},{"file":"marketing/google-play.png","sha256":"f72611e2df8e88204009fd896d05d5e8e83c77009c63943bbffa169559934849","bytes":4904},{"file":"marketing/onlyfast-garage-1280.webp","sha256":"3db4ede9f7a05a37b9bae29703997febb16c364f4f1d78f1264611c0e03d1c6c","bytes":139044},{"file":"marketing/onlyfast-garage-1821.webp","sha256":"b40ca3f6eace9c4b52e5c98c7baaaf9901745cf23f61bf306a912d9c7497c442","bytes":223992},{"file":"marketing/onlyfast-garage-640.webp","sha256":"9281da1a6122eadca5a44f1d3ece6df671f961aac9fdccd2a003df7abfe9e9ca","bytes":47644},{"file":"marketing/onlyfast-garage-portrait-1122.webp","sha256":"afdd4e2a3dc5ce163a0c511c738664720431220e8d424f54e09cce4f765ddd82","bytes":270908},{"file":"marketing/onlyfast-garage-portrait-480.webp","sha256":"a294cd7bb55c212b0dfadd0e29cba89a6ac4b1f84f1bf7d277496b6ec8c2763a","bytes":74336},{"file":"marketing/onlyfast-garage-portrait-800.webp","sha256":"7c60d5973e5be16a377e650753fe852df8337b1fe32a1a65aa1dc09d002caafa","bytes":168270},{"file":"marketing/track-trace-gauge.png","sha256":"902f548b52a9fcdd196cf519024b78955e36902265a835bf35087a4a34919e44","bytes":95106},{"file":"onlyfast-class-icons/dirt-late-model/dirt-late-model-blue.png","sha256":"03d0fc1e7dc5081be10773a4466f958de9b6f309452be419749611fec7b2d18c","bytes":7772},{"file":"onlyfast-class-icons/dirt-late-model/dirt-late-model-white.png","sha256":"567d2136907189ec9a9bd4225a38c7839dd8d41998cbcddf9d1737b8128caf44","bytes":9607},{"file":"onlyfast-class-icons/dwarf/dwarf-blue.png","sha256":"2020fd628a9ab21c2c4b0601777c2602915792c869b5b3987db841c4865fac58","bytes":10360},{"file":"onlyfast-class-icons/dwarf/dwarf-white.png","sha256":"4223817542c4b8773ce4f6a450e9a0bea916d7b7b437ecaf6b45cc1fa7287904","bytes":11304},{"file":"onlyfast-class-icons/lightning-sprint/lightning-sprint-blue.png","sha256":"12c34e38af5dbe59b9b50ed4a700a08aa9f932d0e44c9a44069fb6e77b1c87d2","bytes":13058},{"file":"onlyfast-class-icons/lightning-sprint/lightning-sprint-white.png","sha256":"12c948ec92c4f4e16bcd1bfe09b29317b579af925368274916354478e0923771","bytes":13727},{"file":"onlyfast-class-icons/midget/midget-blue.png","sha256":"489a9e016179d36bb8a50ed10ac3864e706942fddf40f05ab98012b4a21a8d7b","bytes":10507},{"file":"onlyfast-class-icons/midget/midget-white.png","sha256":"3b0129d72c0c83510a01eef828a275255d50a750e85ea5d396b4404365f20416","bytes":11533},{"file":"onlyfast-class-icons/modified/modified-blue.png","sha256":"de99b02a250616d64608fb84f2df2258005a7045d300a5c146d2be5dcfda302d","bytes":9911},{"file":"onlyfast-class-icons/modified/modified-white.png","sha256":"251cacd028084b912f7bedac9aed893cbbb7ab8cac228bcdddc0e26183197903","bytes":10748},{"file":"onlyfast-class-icons/non-wing-sprint/non-wing-sprint-blue.png","sha256":"4f2d6cb331d5d2afa80eb73e06af1f6b09ddf8afb270a10d66af927366c77243","bytes":10701},{"file":"onlyfast-class-icons/non-wing-sprint/non-wing-sprint-white.png","sha256":"baa80af6ee0b6cafdf33a36a0d90485633afb7ca8ea130d0a0588c29155195ad","bytes":11458},{"file":"onlyfast-class-icons/pavement-oval/legends/legends-blue.png","sha256":"072b2890cf1caf0166a686f75618768127e57b7ecfe1df786ef81663b85dda6d","bytes":17827},{"file":"onlyfast-class-icons/pavement-oval/legends/legends-white.png","sha256":"ca6eac2be5bf90bcdf05c457483bbc54151b472536d7675ccb34d9b896aa7b1c","bytes":13263},{"file":"onlyfast-class-icons/pavement-oval/mini-stock-compact/mini-stock-compact-blue.png","sha256":"411618398cc3df69427e7fc64ce0a14fcc655e7db31c3b75a4e813dde1a36e5a","bytes":15694},{"file":"onlyfast-class-icons/pavement-oval/mini-stock-compact/mini-stock-compact-white.png","sha256":"85910bd9122d64a8bc49d92eb8b83831538ad6bbb4e46300ed7f00e16e356650","bytes":11424},{"file":"onlyfast-class-icons/pavement-oval/pavement-late-model/pavement-late-model-blue.png","sha256":"43632fb5fefcbecc67596051fc96481d6324e6749ebde4efd1200ce712d60a5a","bytes":15331},{"file":"onlyfast-class-icons/pavement-oval/pavement-late-model/pavement-late-model-white.png","sha256":"94c2f31c1aeaa4049cd05cc73a51eb7ff27370a25fb52ca61ab2faa444b35e4f","bytes":10872},{"file":"onlyfast-class-icons/pavement-oval/pavement-modified/pavement-modified-blue.png","sha256":"f3f5034cd8bfe87c0a846404e965984ce5185c0680d0437e5c0d527ed1a39290","bytes":16474},{"file":"onlyfast-class-icons/pavement-oval/pavement-modified/pavement-modified-white.png","sha256":"30cf3fa662103d6cadff6570748e7c55b5a9ece924023eead13b70547f977655","bytes":12562},{"file":"onlyfast-class-icons/pavement-oval/stock-car-arca/stock-car-arca-blue.png","sha256":"9ed40745a59c37a1a75134ffaa2e7500e92cc4b84666bfc69c5e52ec142a7628","bytes":14519},{"file":"onlyfast-class-icons/pavement-oval/stock-car-arca/stock-car-arca-white.png","sha256":"dccfb692b742b12892ed0ae04aa4870bf40bbb7cc21287bca7b9cdfe8a288788","bytes":10653},{"file":"onlyfast-class-icons/pavement-oval/street-stock-sportsman/street-stock-sportsman-blue.png","sha256":"20994333641119542231ac935bf0605ab862f02636c0346279c3f09133cf50db","bytes":15029},{"file":"onlyfast-class-icons/pavement-oval/street-stock-sportsman/street-stock-sportsman-white.png","sha256":"df70cf6653ac4106ad9709b7a1cd0c83929057e70adafa0eca646dd169e6fe7f","bytes":10681},{"file":"onlyfast-class-icons/pure-stock/pure-stock-blue.png","sha256":"889a69f63007106dadc3cda7a4396b639428dd52af17d80d68b9e20a717f9e11","bytes":9095},{"file":"onlyfast-class-icons/pure-stock/pure-stock-white.png","sha256":"e2f8d230d4e3d4d8c1ef0b3492c03dd3c4c572000f647f7260de8194d50ac164","bytes":10522},{"file":"onlyfast-class-icons/road-course/go-karts/go-karts-blue.png","sha256":"aa6499e94a5405288d97e65eb5df8d24d019e4cb245029d3e24f5f19434734c7","bytes":15894},{"file":"onlyfast-class-icons/road-course/go-karts/go-karts-white.png","sha256":"b078acbadc5d09feb4d17de22a26075afa725e5ac0797d7d4ef673fb84b6be19","bytes":11419},{"file":"onlyfast-class-icons/road-course/gt3/gt3-blue.png","sha256":"d786dad9104e52b3678c13d130666f3f72c5f24dc168e0973431981cea65cc26","bytes":15361},{"file":"onlyfast-class-icons/road-course/gt3/gt3-white.png","sha256":"0e65f678f26747a33c24c3c9911e4a363232207e999d8779a9665c3eed95de2c","bytes":12457},{"file":"onlyfast-class-icons/road-course/gt4/gt4-blue.png","sha256":"a05ff797352c196a08b257ee5da34dc36abd9113e349bae83487e95e400be5e1","bytes":15611},{"file":"onlyfast-class-icons/road-course/gt4/gt4-white.png","sha256":"379e7d9697248f4b7451933b35e5b1024883153b702d2b090bfdf7ae7b6125a3","bytes":11742},{"file":"onlyfast-class-icons/road-course/mazda-mx5-spec-miata/mazda-mx5-spec-miata-blue.png","sha256":"df59ae977c072c8685d25f69552b48613cfc09d157b19cd96ade9c2b93362c06","bytes":15141},{"file":"onlyfast-class-icons/road-course/mazda-mx5-spec-miata/mazda-mx5-spec-miata-white.png","sha256":"27959394ff52d4548d39b8e77ee9a4b2d0cf161704e929993632f5154c78dc80","bytes":11657},{"file":"onlyfast-class-icons/road-course/non-winged-open-wheel-formula/non-winged-open-wheel-formula-blue.png","sha256":"54424205f7adfce10343ac09e7426a347c1285fddb5f0924803e364902222480","bytes":13070},{"file":"onlyfast-class-icons/road-course/non-winged-open-wheel-formula/non-winged-open-wheel-formula-white.png","sha256":"ee45023f02ce5133268ccf55e5827fa06345e54033c02837d0e2b9c3ba961582","bytes":10191},{"file":"onlyfast-class-icons/road-course/prototypes/prototypes-blue.png","sha256":"e6aceaaf5a2d0186cc00847c018bf6a83e204474695ff5f9e5f136f9b7d3348c","bytes":14416},{"file":"onlyfast-class-icons/road-course/prototypes/prototypes-white.png","sha256":"f1aa09f8c0b06334c4673f75c618f220c996e0c88184b4b9cfc9b8ca83119fed","bytes":11468},{"file":"onlyfast-class-icons/road-course/touring-car-tcr/touring-car-tcr-blue.png","sha256":"bc485b802531a85ccf4bb73d28ee66b2bac43b0e91892a25ddfdf48621166503","bytes":15570},{"file":"onlyfast-class-icons/road-course/touring-car-tcr/touring-car-tcr-white.png","sha256":"d8ca5a48ef4a9f41735f0f54eb82f4ba9d846afd3a92bc9444d2929d79216dc5","bytes":12613},{"file":"onlyfast-class-icons/road-course/trans-am-ta2/trans-am-ta2-blue.png","sha256":"46563511b7926d64c60862bf2838e9ba76cfdf7f8507c97012cd51e69fc08c43","bytes":14226},{"file":"onlyfast-class-icons/road-course/trans-am-ta2/trans-am-ta2-white.png","sha256":"ae53fb754112bb71523747826f503b3a20a779a08c0b06ef58b5bcd6fdb86bb1","bytes":11281},{"file":"onlyfast-class-icons/road-course/winged-open-wheel-formula/winged-open-wheel-formula-blue.png","sha256":"2bd6baa5f09cc7278e9fd5649adfd34aeb4527295ebf8916d61a2dada90684b2","bytes":14109},{"file":"onlyfast-class-icons/road-course/winged-open-wheel-formula/winged-open-wheel-formula-white.png","sha256":"2f2fc81d5c38087f309f9e32540d80598f324c8868c2a10396b97f2fa1297b94","bytes":10965},{"file":"onlyfast-class-icons/sport-compact/sport-compact-blue.png","sha256":"021f309082350fd070988e2d253a26658245847d8cf394a0418735ffe248ca5d","bytes":11524},{"file":"onlyfast-class-icons/sport-compact/sport-compact-white.png","sha256":"34ee385d16ed2ea58317f8f9f3a97a1f7b451a1e737924624462817a7fb146ef","bytes":11889},{"file":"onlyfast-class-icons/winged-sprint/winged-sprint-blue.png","sha256":"12c34e38af5dbe59b9b50ed4a700a08aa9f932d0e44c9a44069fb6e77b1c87d2","bytes":13058},{"file":"onlyfast-class-icons/winged-sprint/winged-sprint-white.png","sha256":"12c948ec92c4f4e16bcd1bfe09b29317b579af925368274916354478e0923771","bytes":13727},{"file":"onlyfast-logo.png","sha256":"a1938bc5779aba35102f54ee52612ee835195de0eeea36a4b763d9bd4d88cc5b","bytes":449563},{"file":"placeholder.svg","sha256":"b3ea28688af0c18e5c9958a7baafbe6116a42bc5d0cc5c252a85e32b034a70fc","bytes":345},{"file":"robots.txt","sha256":"c7a922ec73099c9c9ce09765851d601d18bbbc945296ecf38363487ca01b5dff","bytes":307},{"file":"rookie-ads/dirt-late-model-bg.png","sha256":"94f764f2942e664b7398880bcfbe22909acff3115d3ea0e70543a365dfd34db6","bytes":2419616},{"file":"rookie-ads/dwarf-car-bg.png","sha256":"e3e173271a98df5c98b67d9bf84be804e8716b49806eb0a062bd88d7e05df51d","bytes":2091414},{"file":"rookie-ads/indycar-bg.png","sha256":"e8e22442fc13dab7d9824ded248d7ee9bee825aaa86cb4424e39c4dd7deb7c6a","bytes":1942282},{"file":"rookie-ads/interstitials/gt3.webp","sha256":"3e03d5b5beb5cb50858e378fc2c02127833f2b526643634e137f2c1c2375d0c5","bytes":58632},{"file":"rookie-ads/interstitials/late-model.webp","sha256":"7aee9cf5e9672b064449fea223284e57f321b8ad93820769df27b08c94d20bd2","bytes":44856},{"file":"rookie-ads/interstitials/sprint-hero.webp","sha256":"d4b45ed7c92b6df2b0cdb0bbc3c5ee4841c753ca6a45f2b4f08f259e320ad77c","bytes":299158},{"file":"rookie-ads/interstitials/sprint-stylized-light.webp","sha256":"392ae677420f1ea2b19471f530aa464292931e2e3588e97478d5feaabe3da017","bytes":202028},{"file":"rookie-ads/interstitials/winged-sprint.webp","sha256":"aa8149740d6e00ecfd1bf27637209373de7c1e8b4672136f6785dcb654fac154","bytes":109508},{"file":"rookie-ads/pavement-stock-bg.png","sha256":"82d9fb79079003370d827b291e673d82322211735b100d65809f39143f2d8196","bytes":1762097},{"file":"rookie-ads/winged-sprint-bg.png","sha256":"52ab8b2129755e07d19343fe8106e15cb39dd173b3a743faddb7792518af8950","bytes":2501342},{"file":"rookie-ads/winged-sprint-centered-bg.png","sha256":"dda944543c2a6dc0970a215dc4f3fbc2b1171c0ad6c37875972d6a4e39c730df","bytes":2580177},{"file":"sitemap.xml","sha256":"97a40495684e08486a61bd883a580937d5d2314e1698fa1dca6297bcf21ec32a","bytes":391},{"file":"track-logos/README.md","sha256":"c55b1dab4c299b55959d0ec40f32d83533d22132e1393f67d395736e6209ab6f","bytes":381},{"file":"assets/HandlingFeedback-dgXceYWe.js","bytes":21206,"sha256":"e87e2b80fb62921584778d483bcdd363b55be60e61789029820db92a917ce1d2"},{"file":"assets/RookieHouseAdContent-CLxXffSR.js","bytes":26814,"sha256":"e2d3e2cba1a9476de3fd0bb1ba7f8843b2bdb781d31d1f973c626b421621f9ca"},{"file":"assets/ScanTimingScreen-oIeAdnJQ.js","bytes":37008,"sha256":"cdb55571117e7e6cc40b4cebda0aa58927aa0ebfa4101b2768d5c70837d9d948"},{"file":"assets/TrackTracePage-1nCDobzo.js","bytes":153196,"sha256":"a28d9b3f8366e529cd9b3dddf5bd35044b85c9d26330355fb7072b2a5181c851"},{"file":"assets/TrackTraceSessionLink-CJlgXI8o.js","bytes":6942,"sha256":"bb743306fe11bccbb1f9432823507d32cb89f7df64ba546a7a870686c594c9da"},{"file":"assets/TrackTraceSessionReview-Bi_SNBuG.js","bytes":159445,"sha256":"375b0682df704d1b63e9f075f1979bf41b9d277ed591d4f876ae3180c337bed2"},{"file":"assets/analyticsWeb-DMtC6lVL.js","bytes":1499,"sha256":"b8f56f9c63fdecc87af57599bb1816bf1a14e37e679bbfc1ca73a81d60c42db1"},{"file":"assets/flag-hk1jw9Vz.js","bytes":215,"sha256":"dbca0ae0dc8ce26e320b0620574e25c8cea150c0465c9ccae862fcbe055c0d84"},{"file":"assets/index.esm-CB_saPtj.js","bytes":30973,"sha256":"e1d98b062aa73aa9b0b2a5435002a8b2354bb33178a66ddf1bf67ed44e81d0a2"},{"file":"assets/index.esm-CwNrh432.js","bytes":773,"sha256":"eaa786cdf7d8d4ee44f463c53701ecb3fa5ac936ad131585feec38e38b7f2d5d"},{"file":"assets/index.esm-CwrQ5JII.js","bytes":18738,"sha256":"fc2b6cd3b628646d9f002203a40769d0151af1a68a56b2e856bffc49349d9653"},{"file":"assets/main-BuzuocAL.js","bytes":1351141,"sha256":"48d69daaa49e37c52fbe61c54318c6e574eaa4e1e485e15cd3a87d3703c48a7f"},{"file":"assets/main-D6ciVABp.css","bytes":203371,"sha256":"ae88018849bc6a3635c4015ebcdd2ba25388efb652256c6e09bd5bf76bfef37b"},{"file":"assets/native2027Billing-HoREzoML.js","bytes":2076,"sha256":"9e6951f2e20c82b19fa059a6e2015dad20dbce503e381094bf9d90fc3a18b943"},{"file":"assets/useAnalyticsVisibility-BZmoUtF5.js","bytes":491,"sha256":"400b0b3bce18a605c7ac428128c44e1ccb1298b2e0defb8aa1718e89f610c953"},{"file":"index.html","bytes":1569,"sha256":"6f6232944a6a1f8aa8b478d79bfacd4cd57b3fc2ecd063791a019bf4d59277e0"}];
async function verifyManifest() {
  const mismatches: string[] = [];
  for (let i=0; i<hosted.length; i+=5) {
    await Promise.all(hosted.slice(i,i+5).map(async ({file,sha256,bytes}) => {
      const response = await request('https://onlyfast.app/'+file,'MANIFEST_ASSET',{cache:'no-store'},18000);
      const raw=await response.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
      if(!response.ok || bytes!==raw.byteLength || hash!==sha256) mismatches.push(file);
    }));
  }
  return {checked:hosted.length,mismatches};
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405 });
  if (env('SUPABASE_URL') !== PRODUCTION_BILLING_URL ||
    !authorizationMatches(req.headers.get('Authorization') || '', env('BILLING2027_LAUNCH_AUTHORIZATION') || '')) {
    return Response.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  try {
    const { mode } = await req.json();
    requireLaunch(['live-preflight','manifest-preflight','preflight', 'catalog-preflight', 'prelaunch-reconcile', 'scheduled',
      'test-notification', 'install-scheduler-key'].includes(mode), 'INVALID_LAUNCH_MODE');
    if (mode === 'manifest-preflight') return Response.json(await verifyManifest());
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
      requireLaunch(expected === defaultDeployment, 'UNREVIEWED_DEPLOYMENT');
      const results = await Promise.all([
        request('https://onlyfast.app/app', 'PUBLIC_APPLICATION'),
        request('https://itunes.apple.com/lookup?id=6792149373&country=us', 'APPLE_RELEASE'),
        client.rpc('billing2027_registry'), testReceiptRoutes(),
      ]);
      const [web, apple, registry] = results;
      requireLaunch(!registry.error && Array.isArray(registry.data), 'REGISTRY_UNAVAILABLE');
      requireLaunch(web.ok, 'PUBLIC_APPLICATION_UNAVAILABLE');
      const entry = (await web.text()).match(/\/assets\/main-[A-Za-z0-9_-]+\.js/)?.[0];
      requireLaunch(entry === '/assets/main-BuzuocAL.js', 'PUBLIC_APPLICATION_ENTRY_UNAVAILABLE');
      const asset = await request('https://onlyfast.app' + entry, 'PUBLIC_APPLICATION_ASSET');
      const bundle = await asset.text();
      // Production now serves the reviewed one-line campaign update on top of the activation baseline.
      const served = 'd753d1e172affa681ea0ab29524e4dbdf8ea437d';
      requireLaunch(asset.ok && bundle.includes(served), 'PRODUCTION_COMMIT_MISMATCH');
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
        commit: served, iOS: '1.0.3 visible on the US App Store', android: '73 published in Play Console',
        controls: state.controls, mappedCatalog: 'Four products verified on each store',
        rookieEligibleAccounts: state.rookieCount, grandfathering: state.grandfathering,
        legacyNativeAccounts: state.legacyNativeAccounts.length, setupAssist: 'Production policy present',
        trackTrace: 'Production policy present', receiptPaths: 'Authenticated TEST acknowledged by both production paths',
        deviceAcceptance: 'First real purchase and physical-device checks are separate',
      };
    }
    if (mode==='live-preflight') {
      const report=await verify('live',Date.now());
      const offering=await rc.current();
      requireLaunch(offering===januaryOffering,'LIVE_OFFERING_DRIFT');
      return Response.json({commit:report.commit,offering,controls:report.controls});
    }
    if (mode === 'prelaunch-reconcile') {
      const now = Date.now();
      requireLaunch(now >= Date.parse('2026-12-28T08:00:00Z') && now < Date.parse('2026-12-29T08:00:00Z'),
        'OUTSIDE_PRELAUNCH_RECONCILIATION_WINDOW');
      try {
        const report = await verify('pending', now);
        requireLaunch(await rc.current() === legacyOffering, 'PRELAUNCH_OFFERING_NOT_LEGACY');
        const capture = await rpc('record-final');
        await sendNotice('preflight', report).catch(() => console.error('NOTIFICATION_FAILED_PREFLIGHT'));
        return Response.json({ reconciled: true, capture });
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

