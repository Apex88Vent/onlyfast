import { BETA_FEATURES, getCachedBetaAccess, type BetaAccessSnapshot } from './betaFeatures.ts';
import type { CustomField } from '../components/CustomFieldManager';

export const OFFROAD_RALLY = 'offroad_rally';
export const TROPHY_TRUCK = 'Trophy Truck';
export const CLASS_10 = 'Class 10';

export const OFFROAD_CLASSES = [
  TROPHY_TRUCK, CLASS_10, 'Trophy Truck 2WD', 'Trophy Truck Legends', 'Class 1', 'Trophy Truck Spec',
  'Class 3', 'Class 5', 'Class 5-1600', 'Class 7', 'Class 7F', 'Class 7SX', 'Class 8',
  'Class 9', 'Class 11', 'SCORE Lites', 'Pro Truck', 'Sportsman Unlimited Truck',
  'Sportsman Buggy', 'Class 1/2-1600', 'Class 1700 - Jeepspeed Challenge', 'Sportsman Limited Truck',
  'Class 3000 - Trophy Lite', 'Class 3700 - Jeepspeed Outlaw', 'Class 4400 - Hammer Truck',
  'Class 4700 - Jeepspeed Trophy', 'Rally', 'Rallycross',
];

export const ENABLED_OFFROAD_CLASSES = [TROPHY_TRUCK, CLASS_10] as const;
export type OffroadBetaClass = typeof ENABLED_OFFROAD_CLASSES[number];
export const isOffroadBetaClass = (name?: string | null): name is OffroadBetaClass =>
  ENABLED_OFFROAD_CLASSES.some(car => car === name);
export const isOffroadClass = (name?: string | null) =>
  OFFROAD_CLASSES.some(car => car.toLowerCase() === name?.trim().toLowerCase());

export function canAccessOffroad(access: BetaAccessSnapshot = getCachedBetaAccess()) {
  return access.isBetaTester && access.betaFeaturesEnabled && access.testerKind === 'experimental' &&
    access.enabledFeatures.includes(BETA_FEATURES.testAccountFullAccess) &&
    access.enabledFeatures.includes(BETA_FEATURES.offroadRally);
}

export const OFFROAD_FEEDBACK_KEY = 'offroad_driver_feedback_v1';

export function restoreOffroadCustomFields(saved: Record<string, unknown> | null | undefined, fields: CustomField[], state: Record<string, string>) {
  for (const [name, value] of Object.entries(saved ?? {})) {
    if (typeof value !== 'string') continue;
    let field = fields.find(existing => existing.name === name);
    if (!field) {
      field = { id: `offroad:${name}`, name, type: 'text' };
      fields.push(field);
    }
    state[`custom_${field.id}`] = value;
  }
}
