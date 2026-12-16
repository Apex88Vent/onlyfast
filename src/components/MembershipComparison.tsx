import React from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import { PLANS, tierLimits, type TierLimits, type PlanMeta } from '@/lib/membership';

// Display is derived from the same configuration used by the feature gates.
const comparisonFeatures: { label: string; key: keyof TierLimits; kind?: 'ads' | 'lock' | 'weekend' | 'vehicles' }[] = [
  { label: 'Advertisements', key: 'adsEnabled', kind: 'ads' },
  { label: 'Cars / classes', key: 'maxCars' },
  { label: 'Base setups', key: 'maxBaseSetups' },
  { label: 'Race weekend saves', key: 'maxRaceWeekendSetups' },
  { label: '48-hour edit lock', key: 'raceWeekendSetupLockHours', kind: 'lock' },
  { label: 'Timing uploads / month', key: 'timingUploadsPerMonth' },
  { label: 'Setup Assist', key: 'setupAssistsPerRaceWeekend', kind: 'weekend' },
  { label: 'Setup export', key: 'setupExport' },
  { label: 'Leaderboard uploads', key: 'leaderboardUpload' },
  { label: 'Leaderboard badges', key: 'leaderboardBadges' },
  { label: 'Advanced profile', key: 'advancedProfile' },
  { label: 'Multiple disciplines at once', key: 'maxCars', kind: 'vehicles' },
];

export default function MembershipComparison({ catalog2027 = false, plans = PLANS }: { catalog2027?: boolean; plans?: PlanMeta[] }) {
  const features = catalog2027 ? comparisonFeatures.map(feature => feature.key === 'timingUploadsPerMonth'
    ? { ...feature, label: 'Timing scans / race weekend', key: 'timingUploadsPerRaceWeekend' as const, kind: 'weekend' as const }
    : feature).concat([{ label: 'Track Trace recording', key: 'onlyLapsEnabled' }]) : comparisonFeatures;
  return <details className="membership-comparison group">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded text-lg font-bold text-[#0F172A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0085B7] [&::-webkit-details-marker]:hidden">
      Compare All Features<ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
    </summary>
    <p className="mt-1 mb-4 text-sm text-[#6B7280]">{catalog2027 ? 'Saved data is preserved through plan changes. Historical telemetry reads and archived content follow the existing owner and archive permissions.' : 'Saved setups remain viewable, including after Rookie’s editing window ends.'}</p>
    <div role="table" aria-label="OnlyFast membership features">
      <div role="row" className="sr-only sm:not-sr-only sm:grid sm:grid-cols-[2fr_1fr_1fr_1fr] gap-2 py-3 font-bold text-[#1A1B23]">
        <span role="columnheader">Feature</span>
        {plans.map(plan => <span role="columnheader" key={plan.tier}>{plan.displayName}</span>)}
      </div>
      {features.map(feature => <div role="row" key={feature.label} className="grid grid-cols-3 sm:grid-cols-[2fr_1fr_1fr_1fr] gap-x-2 gap-y-2 border-t border-[#E5E7EB] py-3 text-sm">
        <span role="rowheader" className="col-span-3 sm:col-span-1 font-semibold text-[#1A1B23]">{feature.label}</span>
        {plans.map(plan => {
          const value = tierLimits[plan.tier][feature.key];
          const available = feature.kind === 'vehicles' ? value === 'unlimited' : value;
          const text = feature.kind === 'ads' ? (value ? 'Yes' : 'No') : feature.kind === 'lock' ? (value === null ? 'No' : `${value} hours`) :
            feature.kind === 'vehicles' ? (available ? 'Unlimited' : 'Locked') : typeof value === 'boolean' ? (value ? 'Included' : 'Locked') :
            value === 'unlimited' || value === null ? 'Unlimited' : `${value}${feature.kind === 'weekend' ? ' / weekend' : ''}`;
          return <div role="cell" key={plan.tier} className="min-w-0 text-[#4B5563]">
            <span className="block text-xs font-semibold text-[#6B7280] sm:hidden">{plan.displayName}</span>
            <span className="inline-flex flex-wrap items-center gap-1 mt-1 sm:mt-0 break-words">
              {text === 'Locked' ? <Lock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" /> :
                text === 'Included' ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#00A8E8]" /> : null}
              {text}
            </span>
          </div>;
        })}
      </div>)}
    </div>
    {catalog2027 ? <>
      <p className="mt-4 text-xs text-[#6B7280]">Sportsman and Pro use one active car class. Factory includes all Pro functionality across unlimited supported classes. Upcoming disciplines remain unavailable.</p>
      <p className="mt-2 text-xs text-[#6B7280]">Sportsman retains permanent archives; Pro or Factory is required to access or restore their contents. Locked active setups count toward active-slot limits. Downgrading never deletes saved setups or telemetry.</p>
    </> : <>
    <p className="mt-4 text-xs text-[#6B7280]">Rookie and Pro use one active car/class at a time. The existing vehicle change rules still apply. Teams covers all supported disciplines; upcoming disciplines remain unavailable.</p>
    <p className="mt-2 text-xs text-[#6B7280]">Rookie includes ads, two timing uploads per month and one Setup Assist per race weekend. Its two race weekend saves lock for editing after 48 hours; saved setups remain viewable.</p>
    <p className="mt-2 text-xs text-[#6B7280]">Setup export, leaderboard uploads and badges, and advanced profiles are locked on Rookie. Pro and Teams unlock them, with no 48-hour editing lock.</p>
    </>}
  </details>;
}
