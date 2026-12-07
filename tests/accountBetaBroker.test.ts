import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BETA_OWNER, BETA_SOURCE, createAccountBroker, type BetaConfiguration } from '../supabase/testing-2027/account-beta/broker.ts';
const origin = 'https://onlyfast-owner-beta.vercel.app';
function fixture(overrides: Partial<BetaConfiguration> = {}, user: string = BETA_OWNER, status = 200) {
  let issued = 0; let fetched = 0;
  const handler = createAccountBroker({
    now: () => Date.parse('2026-11-26T18:00:00Z'),
    configuration: async () => ({ user_id: BETA_OWNER, enabled: true, data_ready: true, expires_at: '2026-12-26T00:00:00Z', allowed_origins: [origin], ...overrides }),
    fetcher: async (url, init) => { fetched++; assert.equal(url, BETA_SOURCE + '/auth/v1/user'); assert.equal(init?.method, 'GET'); assert.equal(init?.redirect, 'error'); return new Response(JSON.stringify({ id: user }), { status }); },
    issueSession: async () => { issued++; return { user: { id: BETA_OWNER }, access_token: 'test-access-fixture', refresh_token: 'test-refresh-fixture' }; },
  });
  return { handler, issued: () => issued, fetched: () => fetched };
}
function request(init: RequestInit = {}, suffix = '') { return new Request('https://test.invalid/onlyfast-2027-account-bridge' + suffix, { method: 'POST', headers: { Origin: origin, Authorization: 'Bearer a.b.c' }, ...init }); }
test('owner exchange validates production Auth before issuing testing session', async () => {
  const f = fixture(); const r = await f.handler(request()); assert.equal(r.status, 200); assert.equal(f.fetched(), 1); assert.equal(f.issued(), 1); assert.equal((await r.json()).session.user.id, BETA_OWNER); assert.match(r.headers.get('Cache-Control')!, /no-store/);
});
for (const [name, config] of Object.entries({ revoked: { enabled: false }, expired: { expires_at: '2026-11-01' }, invalidExpiry: { expires_at: 'invalid' }, wrongOwner: { user_id: 'other' }, notReady: { data_ready: false } })) {
  test('broker denies ' + name + ' without issuing a session', async () => { const f = fixture(config); assert.notEqual((await f.handler(request())).status, 200); assert.equal(f.issued(), 0); });
}
test('another verified production user is denied', async () => { const f = fixture({}, 'different-user'); assert.equal((await f.handler(request())).status, 403); assert.equal(f.issued(), 0); });
test('rejected production token is denied', async () => { const f = fixture({}, BETA_OWNER, 401); assert.equal((await f.handler(request())).status, 401); assert.equal(f.issued(), 0); });
test('production Auth outage cannot produce success', async () => { const f = fixture({}, BETA_OWNER, 500); assert.equal((await f.handler(request())).status, 503); assert.equal(f.issued(), 0); });
test('unapproved origin is denied before production Auth', async () => { const f = fixture(); assert.equal((await f.handler(request({ headers: { Origin: 'https://other.vercel.app', Authorization: 'Bearer a.b.c' } }))).status, 403); assert.equal(f.fetched(), 0); });
test('query credentials and removed provisioning route are denied', async () => { const f = fixture(); assert.equal((await f.handler(request({}, '?token=secret'))).status, 400); assert.equal((await f.handler(request({}, '/bootstrap'))).status, 404); assert.equal(f.issued(), 0); });
test('CORS preflight cannot issue a session', async () => { const f = fixture(); assert.equal((await f.handler(request({ method: 'OPTIONS' }))).status, 204); assert.equal(f.issued(), 0); });
test('client identity and Factory tier do not authorize access', async () => { const f = fixture({}, 'different-user'); assert.equal((await f.handler(request({ body: JSON.stringify({ user_id: BETA_OWNER, tier: 'factory' }) }))).status, 403); assert.equal(f.issued(), 0); });
