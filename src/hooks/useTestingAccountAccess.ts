import { useEffect, useState } from 'react';
import { supabase, supabaseUrl } from '@/lib/supabase';
import { useMembershipRevision } from './useMembershipRevision';
import { useRelease2027Controls } from './useRelease2027Controls';

export const is2027Testing = supabaseUrl === 'https://mfzajhnfonrfuiwxgvhe.supabase.co';
export type TestingAccountAccess = { tier: string; selection_required: boolean; active_class: string };

export function useSetupPolicies2027(userId?: string | null) {
  const controls = useRelease2027Controls(userId);
  return is2027Testing || (import.meta.env.ONLYFAST_2027_RELEASE === true && controls.entitlement_enforcement);
}

export function useTestingAccountAccess(userId?: string) {
  const enabled = useSetupPolicies2027(userId);
  const revision = useMembershipRevision();
  const [access, setAccess] = useState<{ userId: string; value: TestingAccountAccess } | null>(null);
  useEffect(() => {
    if (!enabled || !userId) { setAccess(null); return; }
    let active = true; let generation = 0;
    setAccess(null);
    const refresh = async () => {
      const request = ++generation;
      const session = (await supabase.auth.getSession()).data.session;
      if (session?.user.id !== userId) return;
      const result = await supabase.rpc('get_onlyfast_2027_account_access');
      const current = (await supabase.auth.getSession()).data.session;
      if (active && request === generation && current?.user.id === userId) {
        setAccess(result.error ? null : { userId, value: result.data });
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    const focus = () => { void refresh(); };
    window.addEventListener('focus', focus);
    return () => { active = false; generation++; clearInterval(timer); window.removeEventListener('focus', focus); };
  }, [enabled, userId, revision]);
  return enabled && access && access.userId === userId ? access.value : null;
}

export function testingClassReadOnly(access: TestingAccountAccess | null, raceClass: string) {
  if (!access || access.tier === 'unsubscribed') return true;
  if (['factory', 'team', 'admin'].includes(access.tier)) return false;
  return access.selection_required || !raceClass.trim() || raceClass.trim().toLowerCase() !== access.active_class?.trim().toLowerCase();
}
