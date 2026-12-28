export const launchAt = Date.parse('2027-01-01T08:00:00Z');
export const legacyOffering = 'onlyfast_monthly_v1';
export const januaryOffering = 'onlyfast_2027_v1';
export const launchProducts = [
  { plan: '$rc_custom_sportsman_monthly', ios: 'app.onlyfast.2027.sportsman', android: 'onlyfast2027sportsman:monthly', price: 4990000, annual: false, trial: false, entitlement: 'OnlyFast Sportsman' },
  { plan: '$rc_monthly', ios: 'app.onlyfast.2027.pro_monthly', android: 'onlyfast2027promonthly:monthly', price: 7990000, annual: false, trial: true, entitlement: 'OnlyFast Pro' },
  { plan: '$rc_annual', ios: 'app.onlyfast.2027.pro_annual', android: 'onlyfast2027proannual:annual', price: 60000000, annual: true, trial: true, entitlement: 'OnlyFast Pro' },
  { plan: '$rc_custom_factory_monthly', ios: 'app.onlyfast.2027.factory', android: 'onlyfast2027factory:monthly', price: 14990000, annual: false, trial: false, entitlement: 'OnlyFast Teams' },
] as const;

export type LaunchPhase = 'pending' | 'cutover' | 'live' | 'held';
export type LaunchNotice = 'preflight' | 'activated' | 'failed' | 'purchase-hold' | 'recovered';
export type LaunchStep = 'begin' | 'activate' | 'hold' | 'complete';
export type LaunchLease = { token: string; phase: LaunchPhase; previousFailure: boolean; serverNow: string };
export type LaunchResult = {
  status: 'busy' | 'too-early' | 'preflight' | 'activated' | 'healthy' | 'held' | 'failed';
  code?: string;
};

export class LaunchFailure extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export function requireLaunch(check: unknown, code: string): asserts check {
  if (!check) throw new LaunchFailure(code);
}

export type StoreState = {
  store: 'app_store' | 'play_store';
  store_fetched_at: string;
  store_status: { status: string; raw_store_status?: string | null };
  common: {
    duration?: string;
    availability?: { territories?: Record<string, boolean> };
    pricing?: { territory_prices?: Record<string, { amount_micros: number; currency: string }> };
  };
  store_state: {
    introductory_offers?: Record<string, { offer_mode: string; duration: string; number_of_periods: number; start_date?: string; end_date?: string | null }[]>;
    base_plans?: Record<string, {
      state: string;
      auto_renewing_base_plan_type?: { billing_period_duration: string };
      regional_configs?: Record<string, { new_subscriber_availability: boolean }>;
      offers?: Record<string, { state: string; phases?: {
        duration: string;
        recurrence_count: number;
        regional_configs?: Record<string, { free?: boolean }>;
      }[] }>;
    }>;
  };
};

export function verifyLaunchStoreProduct(state: StoreState, product: typeof launchProducts[number],
  store: StoreState['store'], now: number, sku: string) {
  const productCode = sku.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
  const assert = (condition: unknown, problem: string) => requireLaunch(condition, problem + '_' + productCode);
  const freshness = now - Date.parse(state.store_fetched_at);
  assert(state.store === store && state.store_status?.status === 'ok' && freshness >= -30_000 && freshness < 300_000, 'STORE_STATE_UNAVAILABLE');
  const territories = state.common?.availability?.territories;
  const prices = state.common?.pricing?.territory_prices;
  const price = prices?.US ?? prices?.USA;
  assert((territories?.US ?? territories?.USA) === true && price?.amount_micros === product.price &&
    price.currency === 'USD', 'STORE_AVAILABILITY_OR_PRICE');
  if (store === 'app_store') {
    assert(state.store_status.raw_store_status === 'APPROVED', 'APPLE_PRODUCT_NOT_APPROVED');
    assert(state.common.duration === (product.annual ? 'ONE_YEAR' : 'ONE_MONTH'), 'STORE_WRONG_INTERVAL');
    const offers = state.store_state?.introductory_offers;
    const cutoffDate = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const active = (offers?.US ?? offers?.USA ?? []).filter(offer =>
      (!offer.start_date || offer.start_date <= cutoffDate) && (!offer.end_date || offer.end_date > cutoffDate));
    // An Apple purchase without an active intro must display the no-offer variant.
    if (product.trial && active.length===0 && cutoffDate<'2027-01-01') {
      const scheduled=offers?.US ?? offers?.USA ?? [];
      assert(scheduled.length===1 && !!scheduled[0].start_date && scheduled[0].start_date>cutoffDate &&
        scheduled[0].start_date<='2027-01-01' && scheduled[0].offer_mode==='FREE_TRIAL' &&
        scheduled[0].duration==='P2W' && scheduled[0].number_of_periods===1,'APPLE_FUTURE_TERMS');
      return;
    }
    assert(product.trial ? active.length === 1 && active[0].offer_mode === 'FREE_TRIAL' &&
      active[0].duration === 'P2W' && active[0].number_of_periods === 1 : active.length === 0,
    'APPLE_INTRO_OFFER_MISMATCH');
    return;
  }
  const base = state.store_state?.base_plans?.[product.annual ? 'annual' : 'monthly'];
  assert(base?.state === 'ACTIVE' && base.regional_configs?.US?.new_subscriber_availability,
    'PLAY_BASE_PLAN_UNAVAILABLE');
  assert(base?.auto_renewing_base_plan_type?.billing_period_duration === (product.annual ? 'P1Y' : 'P1M'),
    'STORE_WRONG_INTERVAL');
  const offers = Object.entries(base?.offers ?? {}).filter(([, offer]) => offer.state === 'ACTIVE');
  assert(product.trial ? offers.length === 1 && offers[0][0] === 'pro14day2027' &&
    offers[0][1].phases?.length === 1 && offers[0][1].phases[0].duration === 'P14D' &&
    offers[0][1].phases[0].recurrence_count === 1 &&
    offers[0][1].phases[0].regional_configs?.US?.free === true : offers.length === 0,
  'PLAY_INTRO_OFFER_MISMATCH');
}

type Operations = {
  acquire: () => Promise<LaunchLease | null>;
  change: (step: LaunchStep, token: string, code?: string) => Promise<void>;
  verify: (phase: LaunchPhase, now: number) => Promise<Record<string, unknown>>;
  verifyActivation: () => Promise<Record<string, unknown>>;
  getOffering: () => Promise<string>;
  setJanuaryOffering: () => Promise<void>;
  notify: (event: LaunchNotice, data: Record<string, unknown>) => Promise<void>;
  log: (code: string) => void;
};

export async function runJanuaryActivation(operations: Operations, mode: 'preflight' | 'scheduled',
  now = Date.now()): Promise<LaunchResult> {
  async function notify(event: LaunchNotice, report: Record<string, unknown>) {
    try {
      await operations.notify(event, report);
    } catch {
      operations.log('NOTIFICATION_FAILED_' + event.toUpperCase());
    }
  }

  if (mode === 'preflight') {
    const report = await operations.verify('pending', now);
    requireLaunch(await operations.getOffering() === legacyOffering, 'PRELAUNCH_OFFERING_NOT_LEGACY');
    await notify('preflight', report);
    return { status: 'preflight' };
  }
  if (now < Date.parse('2026-12-28T08:00:00Z')) return { status: 'too-early' };
  const lease = await operations.acquire();
  if (!lease) return { status: 'busy' };
  const { phase, token } = lease;
  let result: LaunchResult;
  try {
    requireLaunch(Date.parse(lease.serverNow) >= Date.parse('2026-12-28T08:00:00Z'), 'DATABASE_CLOCK_NOT_READY');
    if (phase === 'held') return { status: 'held' };
    const report = await operations.verify(phase, now);
    const offering = await operations.getOffering();
    if (phase === 'live') {
      requireLaunch(offering === januaryOffering, 'LIVE_OFFERING_DRIFT');
      return { status: 'healthy' };
    }
    if (phase === 'pending') {
      requireLaunch(offering === legacyOffering, 'UNEXPECTED_PRE_CUTOVER_OFFERING');
      await operations.change('begin', token);
    }
    if (offering === legacyOffering) await operations.setJanuaryOffering();
    else requireLaunch(offering === januaryOffering, 'UNEXPECTED_CUTOVER_OFFERING');
    requireLaunch(await operations.getOffering() === januaryOffering, 'JANUARY_OFFERING_READBACK_FAILED');
    await operations.change('activate', token);
    const activated = await operations.verifyActivation();
    await notify(lease.previousFailure ? 'recovered' : 'activated',
      { ...report, ...activated, offering: januaryOffering, purchaseUi: true });
    result = { status: 'activated' };
  } catch (error) {
    const code = error instanceof LaunchFailure ? error.code : 'UNEXPECTED_LAUNCH_ERROR';
    operations.log(code);
    // The database decides from the durable phase in case a preceding request committed
    // but its network reply was lost.
    await operations.change('hold', token, code);
    await notify(phase === 'live' ? 'purchase-hold' : 'failed', { code, purchaseUi: false });
    result = { status: 'failed', code };
  } finally {
    await operations.change('complete', token);
  }
  return result;
}

