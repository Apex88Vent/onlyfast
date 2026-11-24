import { nativePlatform } from './nativeEnvironment';
import type { NativePaywallStage } from './nativePurchaseController';

type Stage = NativePaywallStage | 'membership-request' | 'membership-response' | 'verification-request' | 'verification-response';
type Outcome = 'success' | 'cancelled' | 'pending' | 'blocked' | 'unavailable' | 'timeout' | 'failed';

const enabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('paywallTiming') === '1';
type DeviceBridge = { deviceInfo?: () => Promise<{ appVersion?: unknown; appBuild?: unknown }>; revenueCat?: { presentPaywall?: unknown } };
type Host = Window & { median?: DeviceBridge; gonative?: DeviceBridge; median_app_resumed?: () => void };
let resumed = false;
let versionRequested = false;
let version: string | null = null;
let build: string | null = null;
let attempt = 0;

if (enabled) {
  const host = window as Host;
  const previous = host.median_app_resumed;
  host.median_app_resumed = () => { resumed = true; previous?.call(host); };
}

function numericVersion(value: unknown) {
  return (typeof value === 'string' || typeof value === 'number') && /^\d{1,10}(?:\.\d{1,10}){0,3}$/.test(String(value))
    ? String(value) : null;
}

export function startNativePaywallTiming(tapTime?: number) {
  if (!enabled) return undefined;
  const handler = performance.now();
  const tap = tapTime !== undefined && tapTime > 0 && tapTime <= handler ? tapTime : null;
  const origin = tap ?? handler;
  const platform = nativePlatform(navigator.userAgent, navigator.maxTouchPoints);
  const lifecycle = resumed ? 'resume-observed' : 'no-resume-observed';
  const id = ++attempt;
  const stages: Partial<Record<Stage, number>> = {};
  let last = handler;
  const log = (stage: Stage | 'handler' | 'result' | 'build-info', elapsed: number, outcome?: Outcome) => {
    const data = {
      attempt: id, stage, platform, version, build, lifecycle, outcome, documentAgeMs: Math.round(handler),
      elapsedMs: Math.round(elapsed - origin), previousStageMs: Math.round(elapsed - last),
      t0TapMs: tap === null ? null : 0, t1HandlerMs: Math.round(handler - origin),
      t2BridgeMs: stages['bridge-available'] ?? null, t3PaywallRequestMs: stages['paywall-request'] ?? null,
      t4OfferingReadyMs: null, t5PaywallVisibleMs: null, offeringsCached: null,
    };
    if (stage !== 'build-info') last = elapsed;
    console.info('[OnlyFast paywall timing]', data);
  };
  log('handler', handler);
  const timing = {
    mark(stage: Stage) {
      if (stages[stage] !== undefined) return;
      const now = performance.now();
      stages[stage] = Math.round(now - origin);
      log(stage, now);
      if (stage === 'bridge-available' && !versionRequested) {
        const host = window as Host;
        const bridge = host.median?.deviceInfo ? host.median : host.gonative;
        if (bridge?.deviceInfo) {
          versionRequested = true;
          // Defer this diagnostic-only query so it never blocks presentation.
          void Promise.resolve().then(() => bridge.deviceInfo?.()).then(info => {
            version = numericVersion(info?.appVersion);
            build = numericVersion(info?.appBuild);
            log('build-info', performance.now());
          }).catch(() => { versionRequested = false; });
        }
      }
    },
    finish(outcome: Outcome) { log('result', performance.now(), outcome); },
  };
  const host = window as Host;
  if (typeof (host.median?.revenueCat || host.gonative?.revenueCat)?.presentPaywall === 'function') {
    timing.mark('bridge-available');
  }
  return timing;
}

export function nativePaywallFailure(error: unknown) {
  return error instanceof Error && /did not respond/i.test(error.message) ? 'timeout' : 'failed';
}
