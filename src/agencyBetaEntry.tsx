import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';

const App = lazy(() => import('./App'));

export default function AgencyBetaEntry() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const authorizedUser = useRef<string | null>(null);

  useEffect(() => {
    let current = true;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          if (current && request === revision) {
            authorizedUser.current = null;
            setAuthorized(false);
          }
          return;
        }
        const grant = await supabase.rpc('has_beta_feature', { p_feature_key: 'marketing_agency_demo' });
        const { data: { session } } = await supabase.auth.getSession();
        if (!current || request !== revision || session?.user.id !== data.user.id) return;
        authorizedUser.current = !grant.error && grant.data === true ? data.user.id : null;
        setAuthorized(authorizedUser.current !== null);
        setMessage(authorizedUser.current ? '' : 'This account does not have agency beta access.');
      } catch {
        if (current && request === revision) {
          authorizedUser.current = null;
          setAuthorized(false);
          setMessage('Could not verify agency access. Please try again.');
        }
      } finally {
        if (current && request === revision) setChecking(false);
      }
    };
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id !== authorizedUser.current) {
        ++revision;
        authorizedUser.current = null;
        setAuthorized(false);
      }
      setTimeout(() => { if (current) void refresh(); }, 0);
    });
    const timer = setInterval(() => void refresh(), 60_000);
    void refresh();
    return () => {
      current = false;
      clearInterval(timer);
      data.subscription.unsubscribe();
    };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setMessage('Agency sign-in failed. Check your email and password.');
    } catch {
      setMessage('Agency sign-in is unavailable. Please try again.');
    } finally {
      setSubmitting(false);
      setPassword('');
    }
  }

  if (authorized) return <Suspense fallback={<p className="p-6" role="status">Opening OnlyFast…</p>}><App /></Suspense>;
  const busy = checking || submitting;
  return <main className="min-h-screen grid place-items-center bg-slate-100 p-4 text-slate-900">
    <form onSubmit={signIn} className="w-full max-w-sm space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
      <img src="/onlyfast-logo.png" alt="OnlyFast" className="mx-auto w-48" />
      <h1 className="text-center text-2xl font-bold">2027 agency beta</h1>
      <p className="text-sm text-slate-600">Sign in to the OnlyFast demonstration garage.</p>
      <label className="block">Email
        <input className="mt-1 block w-full rounded border p-3" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} />
      </label>
      <label className="block">Password
        <input className="mt-1 block w-full rounded border p-3" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={busy} />
      </label>
      {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
      <button type="submit" className="w-full rounded-lg bg-sky-700 p-3 font-semibold text-white disabled:opacity-60" disabled={busy}>
        {busy ? 'Checking access…' : 'Sign in to agency beta'}
      </button>
    </form>
  </main>;
}
