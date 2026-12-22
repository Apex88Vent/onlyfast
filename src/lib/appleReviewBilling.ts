import { isMedianIOS } from './nativeEnvironment';
import { supabase, supabaseUrl } from './supabase';

export const APPLE_REVIEW_PATH = '/pricing?appleReview=1';
export const NATIVE_2027_PACKAGES = ['$rc_custom_sportsman_monthly', '$rc_monthly', '$rc_annual', '$rc_custom_factory_monthly'];

type DeviceBridge = { deviceInfo?: () => Promise<{ appVersion?: unknown; appBuild?: unknown }> };
type NativeHost = Window & { median?: DeviceBridge; gonative?: DeviceBridge };
let currentBuild: Promise<boolean> | undefined;

export async function canUseAppleReviewBilling(userId: string) {
  if (supabaseUrl !== 'https://thpyjvwtfvfxiufchrxn.supabase.co' ||
      !isMedianIOS(navigator.userAgent, navigator.maxTouchPoints)) return false;
  // The device version selects this UI only. Authorization comes from the
  // authenticated database grant and is independently checked on every sync.
  const host = window as NativeHost;
  const bridge = host.median?.deviceInfo ? host.median : host.gonative;
  if (!bridge?.deviceInfo) return false;
  try {
    currentBuild ??= Promise.race([
      bridge.deviceInfo().then(info => info.appVersion === '1.0.3' && String(info.appBuild) === '74'),
      new Promise<boolean>(resolve => setTimeout(() => resolve(false), 3000)),
    ]).catch(() => false);
    if (!await currentBuild) return false;
    const session = await supabase.auth.getSession();
    if (session.data.session?.user.id !== userId) return false;
    const grant = await supabase.rpc('get_onlyfast_apple_review_access');
    const current = await supabase.auth.getSession();
    return !grant.error && grant.data === true && current.data.session?.user.id === userId;
  } catch {
    return false;
  }
}
