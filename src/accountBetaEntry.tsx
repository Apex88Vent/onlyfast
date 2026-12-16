import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { createClient } from '@supabase/supabase-js';
import { supabase, supabaseKey, supabaseUrl } from './lib/supabase';

const App = lazy(() => import('./App'));
// Separate, memory-only production Auth client. Its credentials never reach testing tables.
const existingLogin = createClient('https://thpyjvwtfvfxiufchrxn.supabase.co',
  'sb_publishable_ybLt4_i5kyRQxjRv4YbRsg_kcEqzTxv', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'onlyfast-beta-existing-login-memory' },
  });

export default function AccountBetaEntry() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [verified, setVerified] = useState(false);
  const generation = useRef(0);
  const verifiedId = useRef<string | null>(null);
  const validateRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let active = true;
    async function validate() {
      const attempt = ++generation.current;
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!active || attempt !== generation.current) return;
        if (error || !data.user) { verifiedId.current = null; setVerified(false); setBusy(false); return; }
        const access = await supabase.rpc('get_account_beta_access');
        const current = (await supabase.auth.getSession()).data.session;
        if (!active || attempt !== generation.current || current?.user.id !== data.user.id) return;
        if (access.error || access.data?.allowed !== true || access.data?.user_id !== data.user.id) {
          verifiedId.current = null; setVerified(false); setMessage('Private beta access could not be verified. Please sign in again.');
        } else { verifiedId.current = data.user.id; setVerified(true); setMessage(''); }
      } catch { if (active && attempt === generation.current) { verifiedId.current = null; setVerified(false); setMessage('Unable to verify beta access. Check your connection and try again.'); } }
      finally { if (active && attempt === generation.current) setBusy(false); }
    }
    validateRef.current = validate;
    void validate();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session || session.user.id !== verifiedId.current) { verifiedId.current = null; setVerified(false); }
      // Avoid invoking Auth methods inside the SDK's locked callback.
      setTimeout(() => { if (active) void validate(); }, 0);
    });
    const refresh = () => { void validate(); };
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { active = false; listener.subscription.unsubscribe(); clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const production = await existingLogin.auth.signInWithPassword({ email: email.trim(), password });
      setPassword('');
      if (production.error || !production.data.session) throw new Error('Your existing OnlyFast login could not be verified.');
      const result = await fetch(supabaseUrl + '/functions/v1/onlyfast-2027-account-bridge', {
        method: 'POST', headers: { apikey: supabaseKey, Authorization: 'Bearer ' + production.data.session.access_token },
        signal: AbortSignal.timeout(20000), cache: 'no-store', redirect: 'error',
      });
      if (!result.ok) throw new Error(result.status === 403 ? 'This account is not authorized for this private beta.' : 'The beta login service is unavailable. Please try again.');
      const exchanged = await result.json();
      if (exchanged.production_user_id !== production.data.user.id || exchanged.session?.user?.id !== production.data.user.id) throw new Error('The beta identity did not match your login.');
      const installed = await supabase.auth.setSession({ access_token: exchanged.session.access_token, refresh_token: exchanged.session.refresh_token });
      if (installed.error || installed.data.user?.id !== production.data.user.id) throw new Error('Unable to open a verified testing session.');
      await validateRef.current();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.'); setBusy(false); }
    finally { setPassword(''); await existingLogin.auth.signOut({ scope: 'local' }).catch(() => {}); }
  }

  if (verified) return <Suspense fallback={<p role="status" className="p-6">Opening OnlyFast…</p>}><App /></Suspense>;
  return <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-slate-900">
    <form onSubmit={event => void login(event)} className="w-full max-w-sm space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
      <img src="/onlyfast-logo.png" alt="OnlyFast" className="mx-auto w-48" />
      <h1 className="text-center text-2xl font-bold">Your private 2027 beta</h1>
      <p className="text-sm text-slate-600">Use your existing OnlyFast login. Racing changes stay in this testing environment.</p>
      <label className="block">Email<input className="mt-1 block w-full rounded border p-3" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} /></label>
      <label className="block">Password<input className="mt-1 block w-full rounded border p-3" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={busy} /></label>
      {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
      <button className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-60" disabled={busy}>{busy ? 'Verifying access…' : 'Sign in with OnlyFast'}</button>
      <p className="text-xs text-slate-500">Account-only access · Purchases disabled</p>
    </form>
  </main>;
}
