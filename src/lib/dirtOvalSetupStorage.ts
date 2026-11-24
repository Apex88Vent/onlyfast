import { getClassConfig } from './classConfigs.ts';
import { isLegacyRefinedDirtClass, isRefinedDirtClass } from './dirtOvalSetupSchemas.ts';

// The six column-based production classes must NOT acquire the experimental
// library marker: its existing PostgreSQL policy would gate those customers.
// This additive class-bound payload uses the already-supported custom_fields.
export const DIRT_OVAL_KEY = 'onlyfast_dirt_oval_v1';
export const DIRT_ORIGINAL_CUSTOM_FIELDS = 'onlyfast_dirt_original_custom_fields';
type Values = Record<string, string>;
type Row = { race_class?: string; custom_fields?: Record<string, unknown>; [key: string]: unknown };
const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const scalar = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
const fieldsFor = (id: string) => { const c = getClassConfig(id); return [...c.extraSections.flatMap(s => s.fields), ...(c.legacyFields || [])]; };

function readSnapshot(raw: unknown, id: string): { version: 1; race_class: string; schema_id?: string; values: Values } | null {
  if (!object(raw) || raw.version !== 1 || raw.race_class !== id || !object(raw.values) || !Object.values(raw.values).every(v => typeof v === 'string')) return null;
  return raw as { version: 1; race_class: string; schema_id?: string; values: Values };
}
function priorSnapshot(id: string, state: Values) {
  if (!state[DIRT_OVAL_KEY]) return null;
  const parsed = readSnapshot(JSON.parse(state[DIRT_OVAL_KEY]), id);
  if (!parsed) throw new Error('This dirt setup snapshot belongs to another class or unsupported version.');
  return parsed;
}
export function preservedDirtCustomFields(id: string, state: Values): Record<string, unknown> {
  if (!isRefinedDirtClass(id) || !state[DIRT_ORIGINAL_CUSTOM_FIELDS]) return {};
  const backup: unknown = JSON.parse(state[DIRT_ORIGINAL_CUSTOM_FIELDS]);
  if (!object(backup) || backup.race_class !== id || !object(backup.custom_fields)) return {};
  const expectedKey = isLegacyRefinedDirtClass(id) ? DIRT_OVAL_KEY : 'onlyfast_setup_library_v1';
  if ([DIRT_OVAL_KEY, 'onlyfast_setup_library_v1'].some(key => backup.custom_fields[key] !== undefined && (key !== expectedKey || !readSnapshot(backup.custom_fields[key], id)))) {
    throw new Error('Unsupported dirt setup snapshot. Its original data has been preserved; saving is blocked.');
  }
  return { ...backup.custom_fields };
}
export function dirtOriginalFieldsFromRow(row: Row, ignoredKey: string): Values {
  if (!isRefinedDirtClass(row.race_class)) return {};
  const custom = { ...(row.custom_fields || {}) };
  delete custom[ignoredKey];
  return { [DIRT_ORIGINAL_CUSTOM_FIELDS]: JSON.stringify({ race_class: row.race_class, custom_fields: custom }) };
}

// Pure Stock's old form IDs differed from the generic physical columns. Reuse
// the form IDs, read those historical columns, and keep their projections fresh.
export function dirtColumnAlias(id: string, key: string): string {
  return id === 'Pure Stock' ? key.replace(/_(air_pressure|shock_brand|spring_rate)$/, (_, suffix) =>
    `_${({ air_pressure: 'pressure', shock_brand: 'shock', spring_rate: 'spring' } as Record<string, string>)[suffix]}`) : key;
}
export function dirtFieldsFromRow(row: Row): Values {
  const id = row.race_class || '';
  if (!isLegacyRefinedDirtClass(id)) return {};
  const raw = row.custom_fields?.[DIRT_OVAL_KEY];
  const snapshot = readSnapshot(raw, id);
  if ((raw !== undefined && !snapshot) || row.custom_fields?.onlyfast_setup_library_v1 !== undefined) {
    return dirtOriginalFieldsFromRow(row, '');
  }
  const result: Values = {};
  for (const f of fieldsFor(id)) {
    const v = snapshot?.values[f.key] ?? row[f.key] ?? row.custom_fields?.[f.key] ?? row[dirtColumnAlias(id, f.key)];
    if (scalar(v)) result[f.key] = String(v);
  }
  // Never hydrate unknown snapshot keys into row identity or application state.
  // The entire versioned snapshot travels separately so unknown values survive.
  const backup = dirtOriginalFieldsFromRow(row, snapshot ? DIRT_OVAL_KEY : '');
  return { ...result, ...backup, ...(snapshot ? { [DIRT_OVAL_KEY]: JSON.stringify(snapshot) } : {}) };
}
export function buildDirtCustomFields(id: string, state: Values, custom: Record<string, string> = {}): Record<string, unknown> {
  if (!isLegacyRefinedDirtClass(id)) throw new Error('Unknown refined column-based dirt setup class.');
  const prior = priorSnapshot(id, state);
  const original = preservedDirtCustomFields(id, state);
  const values = { ...(prior?.values || {}) };
  for (const f of fieldsFor(id)) values[f.key] = state[f.key] ?? values[f.key] ?? '';
  return { ...original, ...custom, [DIRT_OVAL_KEY]: { version: 1, race_class: id, schema_id: getClassConfig(id).schemaId, values } };
}
export function dirtColumnProjection(id: string, state: Values): Record<string, string | number | null> {
  if (id === 'Modified') return Object.fromEntries(['lr_trailing_arm', 'rr_trailing_arm'].filter(k => state[k] !== undefined).map(key =>
    [key, state[key].trim() !== '' && Number.isFinite(Number(state[key])) ? Number(state[key]) : null]));
  if (id !== 'Pure Stock') return {};
  const result: Record<string, string | number | null> = {};
  for (const c of ['lf', 'rf', 'lr', 'rr']) for (const suffix of ['air_pressure', 'shock_brand', 'spring_rate']) {
    const key = `${c}_${suffix}`, column = dirtColumnAlias(id, key);
    const value = state[key] ?? state[column];
    if (value === undefined) continue;
    result[column] = suffix === 'air_pressure'
      ? value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null
      : value || null;
  }
  return result;
}
