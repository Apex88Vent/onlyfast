import { analyticsEnabledInBuild, getAnalyticsConsent } from './analytics';
import { nativePlatform } from './nativeEnvironment';
import type { NativePaywallStage } from './nativePurchaseController';
import type { Native2027PackageId } from './subscription2027Catalog';
import { supabase } from './supabase';

const plans: Record<Native2027PackageId, string> = {
  $rc_custom_sportsman_monthly: 'sportsman', $rc_monthly: 'pro_month',
  $rc_annual: 'pro_year', $rc_custom_factory_monthly: 'factory',
};
type Failure = 'preflight_error' | 'catalog_error' | 'store_error' | 'timeout' | 'verification_error' | 'plans_error' | 'unavailable_error';
type Stage = 'view' | 'select' | 'attempt' | 'sent' | 'cancelled' | 'pending' | 'returned' | 'existing' | Failure;

function permitted() {
  return analyticsEnabledInBuild() && getAnalyticsConsent() === 'granted';
}

// No persistence, retries, raw exceptions or blocking work on the billing path.
function emit(uid: string, stage: Stage, plan?: Native2027PackageId, attempt?: string) {
  try {
    if (!import.meta.env.ONLYFAST_2027_RELEASE || !uid) return;
    const fault = stage.endsWith('_error') || stage === 'timeout';
    if (!fault && (!permitted() || (plan && !attempt && stage !== 'select'))) return;
    setTimeout(() => {
      void (async () => {
        const platform = nativePlatform(navigator.userAgent, navigator.maxTouchPoints) || 'web';
        // Same coarse operational counters for everyone. Never attach a plan,
        // attempt, user id or error message to a fault report.
        if (fault) {
          await supabase.rpc('of_checkout_fault', { category: stage, device: platform });
          return;
        }
        if (!permitted()) return;
        await supabase.rpc('of_checkout_event', {
          expected_user: uid, event_stage: stage, device: platform,
          package_key: plan ? plans[plan] : null, attempt_id: attempt ?? null,
        });
      })().catch(() => {});
    }, 0);
  } catch { /* Best effort only. */ }
}

export function plansEvent(uid:string, stage:'view'|'select'|'plans_error' | 'unavailable_error', plan?:Native2027PackageId) {
  emit(uid, stage, plan);
}

export function observeCheckout(uid: string, plan?: Native2027PackageId) {
  try {
    if (!import.meta.env.ONLYFAST_2027_RELEASE || !plan) return;
    const attempt = permitted() ? globalThis.crypto?.randomUUID?.() : undefined;
    let phase: Failure = 'preflight_error';
    let sent = false;
    let finished = false;
    const record = (stage:Stage) => emit(uid, stage, plan, attempt);
    record('attempt');
    return {
      observe(stage: NativePaywallStage | 'verification-error') {
        if (stage === 'verification-error') record('verification_error');
        if (stage === 'offering-request') phase = 'catalog_error';
        if (stage === 'offering-response') phase = 'preflight_error';
        if (stage === 'paywall-request' && !sent) {
          sent = true;
          phase = 'store_error';
          record('sent');
        }
      },
      returned(result:{verified:boolean;pending?:boolean}) {
        if (finished) return;
        finished = true;
        if (result.pending) record('pending');
        else if (!result.verified) record('cancelled');
        else record(sent ? 'returned' : 'existing');
      },
      failed(reason: unknown) {
        if (finished) return;
        finished = true;
        try {
          const message = reason instanceof Error ? reason.message : '';
          if (/account changed|account or store environment changed|already in progress|already open/i.test(message)) return;
          record(message.startsWith('The store did not respond.') ? 'timeout' : phase);
        } catch { /* Ignore malformed native errors. */ }
      },
    };
  } catch { return undefined; }
}
