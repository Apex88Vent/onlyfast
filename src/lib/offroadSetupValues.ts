import { calculatePavementWeights } from './pavementSetupValues.ts';

export const OFFROAD_AGGREGATE_WEIGHTS = new Set([
  'offroad_total_weight', 'offroad_front_weight', 'offroad_front_pct',
  'offroad_rear_weight', 'offroad_rear_pct', 'offroad_left_weight',
  'offroad_left_pct', 'offroad_right_weight', 'offroad_right_pct', 'offroad_cross_pct',
]);

function parseWeight(value?: string): number {
  const raw = value?.trim() || '';
  if (/^\d*(?:\.\d+)?$/.test(raw) && raw) return Number(raw);
  const fraction = raw.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (!fraction || Number(fraction[3]) === 0) return NaN;
  return Number(fraction[1] || 0) + Number(fraction[2]) / Number(fraction[3]);
}

export function calculateOffroadWeights(state: Record<string, string>): Record<string, string> {
  const [lf, rf, lr, rr] = ['lf', 'rf', 'lr', 'rr'].map(corner => parseWeight(state['offroad_' + corner + '_weight']));
  if (![lf, rf, lr, rr].every(Number.isFinite)) return {};
  const shared = calculatePavementWeights({
    lf_corner_weight: String(lf), rf_corner_weight: String(rf),
    lr_corner_weight: String(lr), rr_corner_weight: String(rr),
  });
  if (shared.total_weight === undefined) return {};
  const total = lf + rf + lr + rr;
  const round = (value: number) => String(Number(value.toFixed(2)));
  return {
    offroad_total_weight: shared.total_weight,
    offroad_front_weight: round(lf + rf), offroad_rear_weight: round(lr + rr),
    offroad_left_weight: round(lf + lr), offroad_right_weight: round(rf + rr),
    ...(total > 0 ? {
      offroad_front_pct: shared.front_weight_pct, offroad_rear_pct: shared.rear_weight_pct,
      offroad_left_pct: shared.left_side_pct, offroad_right_pct: round(100 * (rf + rr) / total),
      offroad_cross_pct: shared.cross_weight,
    } : {}),
  };
}

export function readTerrainProfile(value?: string): string[] {
  if (!value) return [];
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items.filter((item): item is string => typeof item === 'string') : [value];
  } catch { return [value]; }
}

interface AdditionalMeasurement { number: number; value: string }
export function readAdditionalMeasurements(value?: string): AdditionalMeasurement[] {
  if (!value) return [];
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items.filter((item): item is AdditionalMeasurement =>
      !!item && Number.isSafeInteger(item.number) && item.number > 0 && typeof item.value === 'string') : [];
  } catch { return []; }
}
