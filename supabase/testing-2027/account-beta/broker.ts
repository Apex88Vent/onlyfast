export const BETA_OWNER = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';
export const BETA_SOURCE = 'https://thpyjvwtfvfxiufchrxn.supabase.co';
export const BETA_TARGET = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
export interface BetaConfiguration {
  user_id: string; enabled: boolean; data_ready: boolean; expires_at: string; allowed_origins: string[];
}
export interface TestingSession { access_token: string; refresh_token: string; user: { id: string } }
export interface BrokerDependencies {
  configuration(): Promise<BetaConfiguration | null>; issueSession(): Promise<TestingSession>;
  fetcher: typeof fetch; now(): number;
}
export function createAccountBroker(deps: BrokerDependencies) {
  return async (request: Request) => {
    let cors: Record<string, string> = {};
    const reply = (status: number, code: string, session?: TestingSession) => new Response(JSON.stringify({ code, ...(session ? { session, production_user_id: BETA_OWNER } : {}) }), {
      status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin' },
    });
    try {
      const url = new URL(request.url);
      if (url.search) return reply(400, 'QUERY_CREDENTIALS_DENIED');
      if (url.pathname.endsWith('/bootstrap')) return reply(404, 'NOT_FOUND');
      const config = await deps.configuration();
      if (!config || config.user_id !== BETA_OWNER || !config.enabled || !Number.isFinite(Date.parse(config.expires_at)) || Date.parse(config.expires_at) <= deps.now()) return reply(403, 'BETA_ACCESS_UNAVAILABLE');
      const origin = request.headers.get('Origin') || '';
      if (!config.allowed_origins.includes(origin) || !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)) return reply(403, 'BETA_ORIGIN_DENIED');
      cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST,OPTIONS', 'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info' };
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method !== 'POST') return reply(405, 'POST_REQUIRED');
      if (!config.data_ready) return reply(503, 'PERSONAL_DATA_NOT_READY');
      const authorization = request.headers.get('Authorization') || '';
      if (authorization.length > 8192 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) return reply(401, 'EXISTING_LOGIN_REQUIRED');
      const verified = await deps.fetcher(BETA_SOURCE + '/auth/v1/user', {
        method: 'GET', headers: { apikey: 'sb_publishable_ybLt4_i5kyRQxjRv4YbRsg_kcEqzTxv', Authorization: authorization },
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (verified.status === 401 || verified.status === 403) return reply(401, 'EXISTING_LOGIN_REQUIRED');
      if (!verified.ok) return reply(503, 'IDENTITY_VERIFICATION_UNAVAILABLE');
      const productionUser = await verified.json();
      if (productionUser?.id !== BETA_OWNER) return reply(403, 'ACCOUNT_NOT_ALLOWLISTED');
      const session = await deps.issueSession();
      if (session?.user?.id !== BETA_OWNER || !session.access_token || !session.refresh_token) return reply(503, 'TESTING_SESSION_NOT_VERIFIED');
      return reply(200, 'VERIFIED', session);
    } catch { return reply(503, 'BETA_VERIFICATION_UNAVAILABLE'); }
  };
}
