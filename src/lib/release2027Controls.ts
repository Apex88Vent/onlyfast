const features = ['onboarding', 'purchase_ui', 'offering_selection', 'entitlement_enforcement', 'track_trace'] as const;
type Feature = typeof features[number];
export type Release2027Controls = Readonly<Record<Feature | 'january_activation', boolean>>;

export const held2027: Release2027Controls = Object.freeze({
  january_activation: false,
  onboarding: false,
  purchase_ui: false,
  offering_selection: false,
  entitlement_enforcement: false,
  track_trace: false,
});

export function readRelease2027Controls(value: unknown): Release2027Controls {
  if (!value || typeof value !== 'object') return held2027;
  const settings = value as Record<string, unknown>;
  if (settings.january_activation !== true || features.some(feature => typeof settings[feature] !== 'boolean')) return held2027;
  return {
    january_activation: true,
    onboarding: settings.onboarding === true,
    purchase_ui: settings.purchase_ui === true,
    offering_selection: settings.offering_selection === true,
    entitlement_enforcement: settings.entitlement_enforcement === true,
    track_trace: settings.track_trace === true,
  };
}
