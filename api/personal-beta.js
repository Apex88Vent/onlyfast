import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { betaBootScript, betaExitScript } from '../server/personalBetaPresentation.js';

const production = 'https://onlyfast.app';
const beta = 'https://beta.onlyfast.app';
const productionOrigins = new Set([production, 'https://www.onlyfast.app']);
const testing = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
const preview = 'https://onlyfast-geylve9sy-apex88vents-projects.vercel.app';
const owner = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
const cookieName = '__Host-onlyfast-beta';
const cookieOptions = 'Path=/; Secure; HttpOnly; SameSite=Strict';
const api = '/api/personal-beta';
const app = `${production}/app?nativeApp=true`;
const noStore = {
  'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', Vary: 'Cookie, Origin',
};
const htmlPolicy = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' ${testing} wss://${new URL(testing).hostname}; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;

function html(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { ...noStore, ...headers, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': htmlPolicy, 'Permissions-Policy': 'geolocation=(self), accelerometer=(self), gyroscope=(self)' } });
}

function unavailable(status = 404) {
  return html(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>OnlyFast</title><main><h1>OnlyFast</h1><p>This page is unavailable.</p><a href="${app}">Return to OnlyFast</a></main></html>`, status);
}

function json(value, status, headers = {}) {
  return Response.json(value, { status, headers: { ...noStore, ...headers } });
}

function seal(session, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(beta));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(session), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

function openCookie(request, key, now) {
  const value = (request.headers.get('Cookie') ?? '').split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!value || value.length > 3800 || !/^[\w-]+$/.test(value)) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(beta));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const session = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
    return session.user?.id === owner && session.expires_at > now ? session : null;
  } catch {
    return null;
  }
}

const mime = {
  js: /^(?:text|application)\/(?:javascript|ecmascript)\b/i, css: /^text\/css\b/i,
  png: /^image\/png\b/i, webp: /^image\/webp\b/i, svg: /^image\/svg\+xml\b/i,
  ico: /^image\/(?:x-icon|vnd\.microsoft\.icon)\b/i, woff2: /^(?:font\/woff2|application\/font-woff2)\b/i,
};

export function createPersonalBeta({ fetcher = fetch, env = process.env, now = () => Math.floor(Date.now() / 1000) } = {}) {
  async function rpc(path, authorization, headers = {}) {
    return fetcher(`${testing}${path}`, { method: 'POST', headers: { apikey: env.ONLYFAST_PERSONAL_BETA_TEST_KEY,
      Authorization: authorization, 'Content-Type': 'application/json', ...headers }, body: '{}',
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000) });
  }

  async function leaseCurrent(session) {
    const result = await rpc('/rest/v1/rpc/get_account_beta_access', `Bearer ${session.access_token}`);
    if (!result.ok) return false;
    const lease = await result.json();
    return lease?.allowed === true && lease.user_id === owner;
  }

  return async function handle(request) {
    const url = new URL(request.url);
    const isBetaHost = url.origin === beta;
    const isProductionHost = productionOrigins.has(url.origin);
    const key = Buffer.from(env.ONLYFAST_PERSONAL_BETA_SESSION_KEY ?? '', 'base64url');
    if ((!isBetaHost && !isProductionHost) || env.ONLYFAST_PERSONAL_BETA_ENABLED !== 'true' ||
        key.length !== 32 || !/^sb_publishable_[\w-]+$/.test(env.ONLYFAST_PERSONAL_BETA_TEST_KEY ?? '')) return unavailable();
    try {
      const origin = request.headers.get('Origin') ?? '';
      const action = url.searchParams.get('action');
      const cors = isBetaHost && productionOrigins.has(origin) ? { 'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type' } : {};
      if (request.method === 'OPTIONS' && action === 'enter' && cors['Access-Control-Allow-Origin']) {
        return new Response(null, { status: 204, headers: { ...noStore, ...cors } });
      }
      if (request.method === 'POST' && action === 'exit' && isBetaHost && origin === beta) {
        return html(`<!doctype html><html lang="en"><title>OnlyFast</title><main><a href="${app}">Return to OnlyFast</a></main><script src="${api}?script=exit"></script></html>`, 200,
          { 'Set-Cookie': `${cookieName}=; Max-Age=0; ${cookieOptions}` });
      }
      if (request.method === 'POST' && action === 'exit' && cors['Access-Control-Allow-Origin']) {
        return json({ exited: true }, 200, { ...cors, 'Set-Cookie': `${cookieName}=; Max-Age=0; ${cookieOptions}` });
      }
      if (request.method === 'POST' && (isProductionHost && origin === url.origin && action === 'status' ||
          cors['Access-Control-Allow-Origin'] && action === 'enter')) {
        const authorization = request.headers.get('Authorization') ?? '';
        if (authorization.length > 8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return json({ allowed: false }, 401, cors);
        const eligibility = await rpc('/functions/v1/onlyfast-2027-native-beta-eligibility', authorization);
        const eligible = eligibility.ok && (await eligibility.json()).allowed === true;
        if (action === 'status') return json({ allowed: eligible }, 200);
        if (!eligible) return json({ allowed: false }, 403, cors);
        // Check upstream access before accepting the switch. Vercel credentials
        // are sent only between servers and only to the pinned deployment.
        const oidc = request.headers.get('x-vercel-oidc-token') || env.VERCEL_OIDC_TOKEN;
        if (!oidc) return json({ allowed: false }, 503, cors);
        const upstream = await fetcher(`${preview}/`, { headers: { 'x-vercel-trusted-oidc-idp-token': oidc },
          redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!upstream.ok || !upstream.headers.get('content-type')?.startsWith('text/html')) return json({ allowed: false }, 503, cors);
        await upstream.body?.cancel();
        const result = await rpc('/functions/v1/onlyfast-2027-account-bridge', authorization, { Origin: preview });
        if (!result.ok) return json({ allowed: false }, result.status === 401 || result.status === 403 ? 403 : 503, cors);
        const grant = await result.json();
        const granted = grant.session;
        if (grant.production_user_id !== owner || granted?.user?.id !== owner ||
            typeof granted.access_token !== 'string' || typeof granted.refresh_token !== 'string' ||
            !Number.isSafeInteger(granted.expires_at) || granted.expires_at <= now()) return json({ allowed: false }, 403, cors);
        const session = { access_token: granted.access_token, refresh_token: granted.refresh_token,
          expires_at: granted.expires_at, expires_in: granted.expires_at - now(), token_type: 'bearer', user: { id: owner } };
        if (!await leaseCurrent(session)) return json({ allowed: false }, 403, cors);
        const cookie = seal(session, key);
        if (cookie.length > 3800) return json({ allowed: false }, 503, cors);
        return json({ allowed: true }, 200, { ...cors, 'Set-Cookie': `${cookieName}=${cookie}; Max-Age=${session.expires_in}; ${cookieOptions}` });
      }
      if (!isBetaHost || request.method !== 'GET') return unavailable();
      if (url.searchParams.get('script') === 'exit') {
        return new Response(betaExitScript, { headers: { ...noStore, 'Content-Type': 'text/javascript; charset=utf-8' } });
      }
      const session = openCookie(request, key, now());
      if (!session) return unavailable();
      if (url.searchParams.get('script') === 'boot') {
        return new Response(betaBootScript, { headers: { ...noStore, 'Content-Type': 'text/javascript; charset=utf-8' } });
      }
      if (action === 'session' || action === 'active') {
        // This endpoint supplies testing credentials only to a same-origin fetch.
        if (request.headers.get('sec-fetch-site') !== 'same-origin' || !await leaseCurrent(session)) return json({ allowed: false }, 403);
        return json(action === 'session' ? { session } : { allowed: true }, 200);
      }
      const path = url.searchParams.get('page');
      if (!path) return unavailable();
      const asset = /^\/(?:assets\/)?[\w.-]+\.(js|css|png|webp|svg|ico|woff2)$/.exec(path);
      if (!asset && !/^\/(?:[\w-]+\/)*[\w-]*$/.test(path)) return unavailable();
      const oidc = request.headers.get('x-vercel-oidc-token') || env.VERCEL_OIDC_TOKEN;
      if (!oidc || !asset && !await leaseCurrent(session)) return unavailable(403);
      const upstream = await fetcher(`${preview}${asset ? path : '/'}`, {
        headers: { 'x-vercel-trusted-oidc-idp-token': oidc }, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      const contentType = upstream.headers.get('content-type') ?? '';
      if (!upstream.ok) return unavailable(upstream.status === 404 ? 404 : 503);
      if (asset) {
        if (!mime[asset[1]].test(contentType)) return unavailable();
        return new Response(upstream.body, { headers: { ...noStore, 'Content-Type': contentType } });
      }
      if (!contentType.startsWith('text/html')) return unavailable(503);
      const body = await upstream.text();
      const entry = /<script type="module" crossorigin src="(\/assets\/[\w-]+\.js)"><\/script>/;
      if (!entry.test(body) || !body.includes('<div id="root"></div>')) return unavailable(503);
      return html(body.replace(entry, `<script defer src="${api}?script=boot" data-entry="$1"></script>`)
        .replace('<div id="root"></div>', '<div id="root"></div><noscript><a href="https://onlyfast.app/app?nativeApp=true">Return to OnlyFast</a></noscript>'));
    } catch {
      return unavailable(503);
    }
  };
}

const handle = createPersonalBeta();
export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
