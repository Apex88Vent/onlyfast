/** Inactive preparation only. Verifies one existing identity; never mints sessions or grants access. */
export const ACCOUNT_BETA_TARGET = {
  team: 'team_smopqnOs6cFIL3nxEZ7O9O7Z', project: 'prj_yPHsgwfcKm4LfEmpzkop9XwHVRmR',
  branch: 'develop/onlyfast-2027', production: 'https://thpyjvwtfvfxiufchrxn.supabase.co',
  testing: 'https://mfzajhnfonrfuiwxgvhe.supabase.co',
} as const;
type Environment = (name: string) => string | undefined;
class Denied extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}
const deny = (status: number, code: string): never => { throw new Denied(status, code); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function configuration(env: Environment) {
  if (env('VERCEL_ENV') !== 'preview' || env('VERCEL_GIT_COMMIT_REF') !== ACCOUNT_BETA_TARGET.branch ||
      env('ONLYFAST_BETA_PROJECT_ID') !== ACCOUNT_BETA_TARGET.project || env('ONLYFAST_BETA_TEAM_ID') !== ACCOUNT_BETA_TARGET.team ||
      env('ONLYFAST_BETA_TESTING_URL') !== ACCOUNT_BETA_TARGET.testing) deny(503, 'BETA_TARGET_NOT_VERIFIED');
  const owner = env('ONLYFAST_BETA_OWNER_UUID') || '';
  const key = env('ONLYFAST_BETA_PRODUCTION_PUBLISHABLE_KEY') || '';
  const origin = env('ONLYFAST_BETA_ORIGIN') || '';
  if (!uuid.test(owner) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) deny(503, 'BETA_OWNER_CONFIGURATION_REQUIRED');
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || parsed.protocol !== 'https:' || !/^[a-z0-9-]+\.vercel\.app$/.test(parsed.hostname)) deny(503, 'BETA_ORIGIN_NOT_VERIFIED');
  } catch { deny(503, 'BETA_ORIGIN_NOT_VERIFIED'); }
  return { owner, key, origin };
}
/** Independently validates the production token using the production Auth service. No database or testing RPC receives it. */
export async function verifyExistingBetaIdentity(request: Request, env: Environment, fetcher: typeof fetch = fetch) {
  const config = configuration(env);
  if (request.method !== 'POST') deny(405, 'POST_REQUIRED');
  if (new URL(request.url).search) deny(400, 'QUERY_CREDENTIALS_NOT_ACCEPTED');
  if (request.headers.get('Origin') !== config.origin) deny(403, 'BETA_ORIGIN_DENIED');
  const authorization = request.headers.get('Authorization') || '';
  if (authorization.length > 8192 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)) deny(401, 'EXISTING_ACCOUNT_AUTH_REQUIRED');
  let response: Response;
  try {
    response = await fetcher(ACCOUNT_BETA_TARGET.production + '/auth/v1/user', {
      method: 'GET', headers: { apikey: config.key, Authorization: authorization },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
  } catch { return deny(503, 'IDENTITY_VERIFICATION_UNAVAILABLE'); }
  if (response.status === 401 || response.status === 403) deny(401, 'EXISTING_ACCOUNT_AUTH_REQUIRED');
  if (!response.ok) deny(503, 'IDENTITY_VERIFICATION_UNAVAILABLE');
  let identity: { id?: unknown };
  try { identity = await response.json(); } catch { return deny(503, 'IDENTITY_VERIFICATION_UNAVAILABLE'); }
  if (!identity || typeof identity.id !== 'string' || identity.id !== config.owner) deny(403, 'ACCOUNT_NOT_ALLOWLISTED');
  return { productionUserId: identity.id, testingProject: ACCOUNT_BETA_TARGET.testing };
}
/** Readiness response deliberately remains blocked even after identity verification. */
export async function accountBetaIdentityPreflight(request: Request, env: Environment, fetcher: typeof fetch = fetch) {
  let status: number, body: Record<string, unknown>;
  try {
    const identity = await verifyExistingBetaIdentity(request, env, fetcher);
    status = 409;
    body = { ready: false, code: 'TESTING_IDENTITY_EXCHANGE_NOT_INSTALLED', production_user_id: identity.productionUserId };
  } catch (error) {
    status = error instanceof Denied ? error.status : 503;
    body = { ready: false, code: error instanceof Denied ? error.code : 'IDENTITY_VERIFICATION_UNAVAILABLE' };
  }
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache',
    'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin',
  } });
}
