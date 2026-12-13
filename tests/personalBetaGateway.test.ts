import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { createPersonalBeta } from '../api/personal-beta.js';

const production = 'https://onlyfast.app';
const beta = 'https://beta.onlyfast.app';
const preview = 'https://onlyfast-geylve9sy-apex88vents-projects.vercel.app';
const testing = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
const owner = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
const authorized = 'Bearer owner.production.fixture';
const testAccess = 'owner.testing.fixture';
const protectedDocument = '<!doctype html><html><head><script type="module" crossorigin src="/assets/main-abc.js"></script></head><body><div id="root"></div></body></html>';

function fixture() {
  const calls: string[] = [];
  const state = { lease: true, upstreamProtected: false, now: 1700000000 };
  const handler = createPersonalBeta({
    env: { ONLYFAST_PERSONAL_BETA_ENABLED: 'true', ONLYFAST_PERSONAL_BETA_TEST_KEY: 'sb_publishable_fixture',
      ONLYFAST_PERSONAL_BETA_SESSION_KEY: Buffer.alloc(32, 10).toString('base64url'), VERCEL_OIDC_TOKEN: 'trusted-server-fixture' },
    now: () => state.now,
    fetcher: async (input, options) => {
      const url = new URL(String(input));
      const headers = new Headers(options?.headers);
      calls.push(url.origin + url.pathname);
      if (url.origin === preview) {
        assert.equal(headers.get('x-vercel-trusted-oidc-idp-token'), 'trusted-server-fixture');
        assert.equal(headers.get('Authorization'), null);
        assert.equal(headers.get('Cookie'), null);
        if (state.upstreamProtected) return Response.redirect('https://vercel.com/login', 302);
        if (url.pathname === '/assets/main-abc.js') return new Response('export {}', { headers: { 'Content-Type': 'text/javascript' } });
        assert.equal(url.pathname, '/');
        return new Response(protectedDocument, { headers: { 'Content-Type': 'text/html' } });
      }
      assert.equal(url.origin, testing);
      assert.equal(headers.get('x-vercel-trusted-oidc-idp-token'), null);
      if (url.pathname.endsWith('native-beta-eligibility')) {
        return Response.json({ allowed: state.lease && headers.get('Authorization') === authorized });
      }
      if (url.pathname.endsWith('account-bridge')) {
        assert.equal(headers.get('Origin'), preview);
        assert.equal(headers.get('Authorization'), authorized);
        return Response.json({ production_user_id: owner, session: { access_token: testAccess, refresh_token: 'testing-refresh-fixture',
          expires_at: state.now + 600, user: { id: owner } } });
      }
      assert.equal(url.pathname, '/rest/v1/rpc/get_account_beta_access');
      assert.equal(headers.get('Authorization'), `Bearer ${testAccess}`);
      return Response.json({ allowed: state.lease, user_id: owner });
    },
  });
  return { handler, state, calls };
}

const request = (host: string, query: string, options?: RequestInit) =>
  new Request(`${host}/api/personal-beta?${query}`, options);

test('authorized Android handoff, protected assets, testing session and exit use separate origins', async () => {
  const { handler } = fixture();
  const status = await handler(request(production, 'action=status', { method: 'POST', headers: { Origin: production, Authorization: authorized } }));
  assert.deepEqual(await status.json(), { allowed: true });
  assert.equal(status.headers.get('Set-Cookie'), null);
  const preflight = await handler(request(beta, 'action=enter', { method: 'OPTIONS', headers: { Origin: production } }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), production);
  const entry = await handler(request(beta, 'action=enter', { method: 'POST', headers: { Origin: production, Authorization: authorized } }));
  assert.deepEqual(await entry.json(), { allowed: true });
  const cookie = entry.headers.get('Set-Cookie')!;
  assert.match(cookie, /^__Host-onlyfast-beta=[\w-]+; Max-Age=600; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
  assert(!cookie.includes(testAccess));
  const headers = { Cookie: cookie.split(';')[0] };
  const html = await handler(request(beta, 'page=/track-trace', { headers }));
  assert.equal(html.status, 200);
  assert.match(html.headers.get('Content-Security-Policy')!, new RegExp(`connect-src 'self' ${testing}`));
  const body = await html.text();
  assert.match(body, /script=boot/);
  assert(!body.includes('trusted-server-fixture'));
  assert(!body.includes(testAccess));
  assert.equal((await handler(request(beta, 'page=/assets/main-abc.js'))).status, 404);
  assert.equal((await handler(request(beta, 'page=/assets/main-abc.js', { headers }))).status, 200);
  assert.equal((await handler(request(production, 'action=session', { headers }))).status, 404);
  const handoff = await handler(request(beta, 'action=session', { method: 'POST', headers: { ...headers, Origin: beta } }));
  assert.equal((await handoff.json()).session.access_token, testAccess);
  assert.equal(handoff.headers.get('Access-Control-Allow-Origin'), null);
  const exit = await handler(request(beta, 'action=exit', { method: 'POST', headers: { ...headers, Origin: beta } }));
  assert.match(exit.headers.get('Set-Cookie')!, /^__Host-onlyfast-beta=; Max-Age=0/);
  assert.match(await exit.text(), /https:\/\/onlyfast\.app\/app\?nativeApp=true/);
  assert.equal((await handler(request(beta, 'page=/app'))).status, 404);
});

test('ordinary accounts, other origins, revoked grants and upstream sign-in fail closed', async () => {
  const { handler, state, calls } = fixture();
  const denied = await handler(request(beta, 'action=enter', { method: 'POST', headers: { Origin: production, Authorization: 'Bearer ordinary.production.fixture' } }));
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Set-Cookie'), null);
  assert(!calls.some(call => call.startsWith(preview)));
  assert.equal((await handler(request(beta, 'action=enter', { method: 'POST', headers: { Origin: 'https://outside.invalid', Authorization: authorized } }))).status, 404);
  state.upstreamProtected = true;
  const blocked = await handler(request(beta, 'action=enter', { method: 'POST', headers: { Origin: production, Authorization: authorized } }));
  assert.equal(blocked.status, 503);
  assert.equal(blocked.headers.get('Location'), null);
  assert(!await blocked.text().then(body => body.includes('vercel.com')));
  state.upstreamProtected = false;
  const accepted = await handler(request(beta, 'action=enter', { method: 'POST', headers: { Origin: production, Authorization: authorized } }));
  const Cookie = accepted.headers.get('Set-Cookie')!.split(';')[0];
  assert.equal((await handler(request(beta, 'action=session', { method: 'POST', headers: { Cookie, Origin: production } }))).status, 403);
  assert.equal((await handler(request(beta, 'page=/app', { headers: { Cookie: `${Cookie}AA` } }))).status, 404);
  state.lease = false;
  assert.equal((await handler(request(beta, 'page=/app', { headers: { Cookie } }))).status, 403);
  state.lease = true;
  state.now += 601;
  assert.equal((await handler(request(beta, 'page=/app', { headers: { Cookie } }))).status, 404);
});

test('testing-stage eligibility checks the production identity before reading the existing private grant', async () => {
  const source = readFileSync(new URL('../supabase/functions/onlyfast-2027-native-beta-eligibility/index.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const env = { SUPABASE_URL: testing, SUPABASE_SERVICE_ROLE_KEY: 'testing-service-fixture' };
  let handle: (request: Request) => Promise<Response>;
  let configReads = 0;
  let ready = true;
  const Deno = { env: { get: key => env[key] }, serve: callback => { handle = callback; } };
  const upstream = async (input, options) => {
    const url = new URL(String(input));
    const headers = new Headers(options.headers);
    if (url.hostname === 'thpyjvwtfvfxiufchrxn.supabase.co') {
      assert.equal(url.pathname, '/auth/v1/user');
      return Response.json({ id: headers.get('Authorization') === authorized ? owner : 'foreign-fixture' });
    }
    assert.equal(url.origin, testing);
    assert.equal(url.pathname, '/rest/v1/rpc/account_beta_configuration');
    assert.equal(headers.get('Authorization'), 'Bearer testing-service-fixture');
    configReads++;
    return Response.json({ user_id: owner, enabled: true, data_ready: ready, expires_at: '2099-01-01T00:00:00Z' });
  };
  new Function('Deno', 'fetch', compiled)(Deno, upstream);
  const call = authorization => handle(new Request(`${testing}/functions/v1/onlyfast-2027-native-beta-eligibility`,
    { method: 'POST', headers: authorization ? { Authorization: authorization } : {} }));
  assert.equal((await call(null)).status, 401);
  assert.deepEqual(await (await call('Bearer other.production.fixture')).json(), { allowed: false });
  assert.equal(configReads, 0);
  assert.deepEqual(await (await call(authorized)).json(), { allowed: true });
  ready = false;
  assert.deepEqual(await (await call(authorized)).json(), { allowed: false });
  assert.equal(configReads, 2);
  env.SUPABASE_URL = 'https://production.invalid';
  assert.equal((await call(authorized)).status, 503);
  assert.equal(configReads, 2);
});
