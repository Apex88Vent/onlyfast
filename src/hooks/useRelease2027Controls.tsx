import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { held2027, readRelease2027Controls, type Release2027Controls } from '@/lib/release2027Controls';

const Controls = createContext<{ uid: string; settings: Release2027Controls } | null>(null);

export function useRelease2027Controls(uid?: string | null) {
  const value = useContext(Controls);
  return value && (uid === undefined || value.uid === uid) ? value.settings : held2027;
}

export function Release2027ControlsProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<{ uid: string; settings: Release2027Controls } | null>(null);
  useEffect(() => {
    let generation = 0;
    let lastUid: string | undefined;
    let refreshTimer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      const request = ++generation;
      const { data: { session }, error } = await supabase.auth.getSession();
      if (request !== generation) return;
      if (error || !session) { setValue(null); return; }
      const uid = session.user.id;
      const result = await supabase.rpc('get_onlyfast_2027_release_controls');
      if (request === generation) setValue(result.error ? null : { uid, settings: readRelease2027Controls(result.data) });
    };
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user.id;
      if (uid !== lastUid || !uid) {
        ++generation;
        setValue(null);
      }
      lastUid = uid;
      clearTimeout(refreshTimer);
      // Leave the Supabase Auth callback before requesting another SDK operation.
      if (uid) refreshTimer = setTimeout(() => void refresh(), 0);
    });
    const onFocus = () => void refresh();
    const timer = setInterval(onFocus, 30_000);
    window.addEventListener('focus', onFocus);
    return () => {
      ++generation;
      clearTimeout(refreshTimer);
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      data.subscription.unsubscribe();
    };
  }, []);
  return <Controls.Provider value={value}>{children}</Controls.Provider>;
}
