type ScreenBridge = {
  keepScreenOn(): void;
  keepScreenNormal(): void;
};
type Host = Window & {
  median?: { screen?: ScreenBridge };
  gonative?: { screen?: ScreenBridge };
  median_app_resumed?: () => void;
};

export const idleWakeMessage = 'Keep this screen visible and the phone unlocked.';

// Adapted from OnlyLaps' useWakeLock. One owner per GPS session, independent
// of fixes, lap boundaries and React renders. Median commands are fire-and-forget.
export function startScreenWakeLock(report: (message: string) => void, host = window as Host) {
  const { document, navigator } = host;
  let stopped = false;
  let pending = false;
  let suspended = false;
  let lock: WakeLockSentinel | undefined;
  let native: ScreenBridge | undefined;
  let retry: number | undefined;

  function release(sentinel?: WakeLockSentinel) {
    if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
  }

  function unavailable(retryRequest = true) {
    report(native ? 'Screen wake requested from the app.' : 'Wake lock unavailable. ' + idleWakeMessage);
    if (retryRequest && !stopped && !suspended && document.visibilityState === 'visible' && retry === undefined) {
      retry = host.setTimeout(request, 5000);
    }
  }

  async function request() {
    host.clearTimeout(retry);
    retry = undefined;
    if (stopped || suspended || document.visibilityState !== 'visible' || pending || (lock && !lock.released)) return;
    pending = true;
    try {
      if (!navigator.wakeLock?.request) return unavailable(false);
      const sentinel = await navigator.wakeLock.request('screen');
      if (stopped || suspended || document.visibilityState !== 'visible') {
        release(sentinel);
        return;
      }
      if (sentinel.released) return unavailable();
      lock = sentinel;
      report('Screen wake lock active.');
      sentinel.addEventListener('release', () => {
        if (lock !== sentinel || stopped) return;
        lock = undefined;
        unavailable();
      }, { once: true });
    } catch {
      if (!stopped) unavailable();
    } finally {
      pending = false;
    }
  }

  function suspend() {
    suspended = true;
    host.clearTimeout(retry);
    retry = undefined;
    const previous = lock;
    lock = undefined;
    release(previous);
    try { native?.keepScreenNormal(); } catch { /* Bridge may be disconnected. */ }
    native = undefined;
  }

  function resume() {
    if (stopped) return;
    if (document.visibilityState !== 'visible') return suspend();
    suspended = false;
    const screen = host.median?.screen ?? host.gonative?.screen;
    if (typeof screen?.keepScreenOn === 'function' && typeof screen.keepScreenNormal === 'function') {
      try {
        screen.keepScreenOn();
        native = screen;
      } catch { /* Continue with the browser API. */ }
    }
    void request();
  }

  // Some native views resume without a browser visibility transition.
  const previousResume = host.median_app_resumed;
  function appResumed() {
    resume();
    previousResume?.call(host);
  }
  if (host.median || host.gonative) host.median_app_resumed = appResumed;
  document.addEventListener('visibilitychange', resume);
  host.addEventListener('focus', resume);
  host.addEventListener('pageshow', resume);
  host.addEventListener('pagehide', suspend);
  resume();
  return () => {
    stopped = true;
    if (host.median_app_resumed === appResumed) {
      if (previousResume) host.median_app_resumed = previousResume;
      else delete host.median_app_resumed;
    }
    document.removeEventListener('visibilitychange', resume);
    host.removeEventListener('focus', resume);
    host.removeEventListener('pageshow', resume);
    host.removeEventListener('pagehide', suspend);
    suspend();
  };
}
