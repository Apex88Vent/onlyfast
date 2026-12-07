import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2';
import { BETA_OWNER, BETA_TARGET, createAccountBroker } from './broker.ts';
const alias = 'beta-' + BETA_OWNER + '@onlyfast.invalid';
const admin = () => {
  if (Deno.env.get('SUPABASE_URL') !== BETA_TARGET) throw new Error('Wrong testing target');
  return createClient(BETA_TARGET, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
};
Deno.serve(createAccountBroker({
  now: Date.now, fetcher: fetch,
  async configuration() {
    const result = await admin().rpc('account_beta_configuration');
    if (result.error) throw result.error;
    return result.data;
  },
  async issueSession() {
    const client = admin();
    const found = await client.auth.admin.getUserById(BETA_OWNER);
    if (found.error || found.data.user?.email !== alias || found.data.user.app_metadata.onlyfast_production_uuid !== BETA_OWNER) throw new Error('Identity mapping unavailable');
    const link = await client.auth.admin.generateLink({ type: 'magiclink', email: alias });
    if (link.error || link.data.user?.id !== BETA_OWNER || !link.data.properties?.hashed_token) throw new Error('Session issuance failed');
    const anonymous = createClient(BETA_TARGET, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await anonymous.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' });
    if (result.error || result.data.user?.id !== BETA_OWNER || !result.data.session) throw new Error('Session verification failed');
    return result.data.session;
  },
}));
