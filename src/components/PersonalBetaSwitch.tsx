import { useEffect, useState } from 'react';
import { isMedianUserAgent, nativePlatform } from '@/lib/nativeEnvironment';
import { supabase } from '@/lib/supabase';

const api = '/api/personal-beta';
const beta = 'https://beta.onlyfast.app';
const departure = 'onlyfast_personal_beta_departure';

export function finishPersonalBetaReturn() {
  try { if (!sessionStorage.getItem(departure)) return; } catch { return; }
  void fetch(`${beta}${api}?action=exit`, { method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'error' })
    .then(response => { if (response.ok) sessionStorage.removeItem(departure); })
    .catch(() => undefined);
}

export default function PersonalBetaSwitch({ ownerId }: { ownerId: string }) {
  const [granted, setGranted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isMedianUserAgent(navigator.userAgent) || nativePlatform(navigator.userAgent, navigator.maxTouchPoints) !== 'android') return;
    const abort = new AbortController();
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== ownerId || abort.signal.aborted) return;
      const response = await fetch(`${api}?action=status`, { method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store', redirect: 'error', signal: abort.signal });
      if (response.ok && (await response.json()).allowed === true && !abort.signal.aborted) setGranted(true);
    })().catch(() => undefined);
    return () => abort.abort();
  }, [ownerId]);

  async function enter() {
    setPending(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== ownerId) throw new Error('Account changed');
      sessionStorage.setItem(departure, 'true');
      const response = await fetch(`${beta}${api}?action=enter`, { method: 'POST', credentials: 'include', cache: 'no-store',
        redirect: 'error', headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!response.ok || (await response.json()).allowed !== true) throw new Error('Beta unavailable');
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id !== ownerId) throw new Error('Account changed');
      window.location.assign(`${beta}/app?nativeApp=true`);
    } catch {
      finishPersonalBetaReturn();
      setError('Beta access is unavailable. Try again in a moment.');
    } finally {
      setPending(false);
    }
  }

  if (!granted) return null;
  return (
    <div role="none">
      <button type="button" role="menuitemcheckbox" aria-checked="false" disabled={pending} onClick={() => void enter()}
        className="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-[#4B5563] hover:bg-[#F5F5F7] disabled:opacity-50">
        Beta Features <span aria-hidden="true">{pending ? 'Opening…' : 'Off'}</span>
      </button>
      {error && <p role="alert" className="px-4 pb-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
