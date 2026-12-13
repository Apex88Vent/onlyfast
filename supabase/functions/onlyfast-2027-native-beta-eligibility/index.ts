const testing = 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
const production = 'https://thpyjvwtfvfxiufchrxn.supabase.co';
const owner = '05d41970-fc36-406a-a5ca-8ff92fd3ed8f';

Deno.serve(async request => {
  const reply = (allowed: boolean, status: number) => Response.json({ allowed }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
  const authorization = request.headers.get('Authorization') ?? '';
  if (request.method !== 'POST') return reply(false, 405);
  if (authorization.length > 8192 || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return reply(false, 401);
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (Deno.env.get('SUPABASE_URL') !== testing || !serviceKey) return reply(false, 503);
  try {
    const identity = await fetch(`${production}/auth/v1/user`, {
      headers: { apikey: 'sb_publishable_ybLt4_i5kyRQxjRv4YbRsg_kcEqzTxv', Authorization: authorization },
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (identity.status === 401 || identity.status === 403) return reply(false, 401);
    if (!identity.ok) return reply(false, 503);
    if ((await identity.json())?.id !== owner) return reply(false, 200);
    const response = await fetch(`${testing}/rest/v1/rpc/account_beta_configuration`, {
      method: 'POST', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: '{}', redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return reply(false, 503);
    const grant = await response.json();
    return reply(grant?.user_id === owner && grant.enabled === true && grant.data_ready === true &&
      Date.parse(grant.expires_at) > Date.now(), 200);
  } catch {
    return reply(false, 503);
  }
});
