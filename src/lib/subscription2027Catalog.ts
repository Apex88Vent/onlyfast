import { tierLimits, type PlanMeta, type TierLimits } from './membership';

export type Tier2027 = 'sportsman' | 'pro' | 'factory';
export const NATIVE_2027_PACKAGE_IDS = {
  sportsman: '$rc_custom_sportsman_monthly',
  proMonthly: '$rc_monthly',
  proAnnual: '$rc_annual',
  factory: '$rc_custom_factory_monthly',
} as const;
export type Native2027PackageId = typeof NATIVE_2027_PACKAGE_IDS[keyof typeof NATIVE_2027_PACKAGE_IDS];

export function native2027PackageId(tier: Tier2027, interval: 'month' | 'year'): Native2027PackageId {
  if (tier !== 'pro') return NATIVE_2027_PACKAGE_IDS[tier];
  return interval === 'year' ? NATIVE_2027_PACKAGE_IDS.proAnnual : NATIVE_2027_PACKAGE_IDS.proMonthly;
}
// New acquisition catalog only. Never use these prices as an existing renewal quote.
export const SUBSCRIPTION_2027: Record<Tier2027, { monthlyPrice: number; annualPrice: number | null; limits: TierLimits }> = {
  sportsman: { monthlyPrice: 4.99, annualPrice: null, limits: tierLimits.sportsman },
  pro: { monthlyPrice: 7.99, annualPrice: 60, limits: tierLimits.pro },
  factory: { monthlyPrice: 14.99, annualPrice: null, limits: tierLimits.factory },
};
export const PLANS_2027: (PlanMeta & { tier: Tier2027 })[] = (['sportsman', 'pro', 'factory'] as const).map(tier => {
  const config = SUBSCRIPTION_2027[tier];
  const limits = config.limits;
  return {
    tier, displayName: tier === 'sportsman' ? 'Sportsman' : tier === 'pro' ? 'Pro' : 'Factory',
    priceDisplay: '$' + config.monthlyPrice.toFixed(2) + '/month',
    buttonText: 'Inspect permissions', recommended: tier === 'pro',
    badge: tier === 'pro' ? 'For solo racers' : undefined,
    description: tier === 'factory' ? 'Every class in your garage.' : 'One selected racing car class.',
    synopsis: [
      limits.maxCars === 'unlimited' ? 'Unlimited racing car classes' : 'One selected racing car class',
      limits.maxBaseSetups === 'unlimited' ? 'Unlimited base setups' : limits.maxBaseSetups + ' active base setups',
      limits.maxRaceWeekendSetups === 'unlimited' ? 'Unlimited regular race setups' : limits.maxRaceWeekendSetups + ' active regular setup slots, including locked setups',
      limits.raceWeekendSetupLockHours === null ? 'No editing time limit' : limits.raceWeekendSetupLockHours + '-hour race setup editing window; saved values, notes and results remain viewable',
      limits.onlyLapsEnabled ? 'Full Track Trace Telemetry access' : 'Track Trace locked — Pro or Factory required for new recording',
      limits.timingUploadsPerRaceWeekend === 'unlimited' ? 'Unlimited timing scans' : limits.timingUploadsPerRaceWeekend + ' timing scans per race weekend',
      limits.setupAssistsPerRaceWeekend === 'unlimited' ? 'Unlimited Setup Assist' : limits.setupAssistsPerRaceWeekend + ' Setup Assist per race weekend',
      limits.onlyLapsEnabled ? 'Archive access and restoration' : 'Permanent archives; Pro or Factory required to access or restore',
      'No advertisements',
    ],
    supportingText: config.annualPrice === null ? 'Monthly only.' : '$' + config.annualPrice.toFixed(0) + '/year · 14 days free for eligible new subscribers',
  };
});

export function subscription2027Price(tier: Tier2027, interval: 'month' | 'year' = 'month') {
  const plan = SUBSCRIPTION_2027[tier];
  return interval === 'year' && plan.annualPrice !== null
    ? '$' + plan.annualPrice.toFixed(0) + '/year'
    : '$' + plan.monthlyPrice.toFixed(2) + '/month';
}

/** Presentation only; original provider plans/SKUs and server permissions are unchanged. */
export function subscription2027TierName(tier: string) {
  if (tier === 'team' || tier === 'teams') return PLANS_2027.find(plan => plan.tier === 'factory')!.displayName;
  if (tier === 'unsubscribed') return 'Historical read-only';
  if (tier === 'rookie') return 'Rookie transition';
  if (tier === 'admin') return 'Admin';
  return PLANS_2027.find(plan => plan.tier === tier)?.displayName || 'Access not verified';
}
