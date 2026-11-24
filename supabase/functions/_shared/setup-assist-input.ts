import { SETUP_ASSIST_SCHEMAS } from './setup-assist-schemas.generated.ts';
import type { AssistClassSchema, AssistDiscipline, AssistFieldSchema } from './setup-assist-schema-types.ts';

export class SetupAssistInputError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

const disciplines: AssistDiscipline[] = ['dirt_oval', 'pavement_oval', 'road_course', 'motorcycle', 'rc'];
export const SETUP_ASSIST_INPUT_INSTRUCTIONS = [
  'Only populated fields are actual current values. Missing fields are unknown, never zero. Values are entered observations, not engineering-validated measurements.',
  'Labels, units, input descriptions and selected-option labels describe the setup UI. A null unit means no separate unit metadata exists; only use units explicitly stated in the label, description or entered value.',
  'Toe direction is separate from magnitude where supplied. A missing direction is unknown. Preserve stated signed-toe conventions; do not guess whether an unlabeled fraction is toe-in or toe-out.',
  'Do not equate torsion-bar diameter, bar rate, coil spring rate, preload, block height or turns. If the measurement scale is absent or ambiguous, acknowledge it.',
  'Shock click datum, clockwise direction and soft/stiff numbering are not established unless explicitly supplied. Do not assume that more clicks or clockwise always increases damping.',
  'Previously saved class fields are historical settings, not proof that a component is currently fitted. Inactive fields are not available adjustment mechanisms. Identify conflicting supplied values instead of silently choosing one.',
  'Weather is existing ambient context, not measured track temperature or proof of wet pavement. Conditions may be shared across sessions; no weather observation time or condition progression is established.',
].join(' ');
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
// Zero is an actual setting. Do not coerce fractions, units, sign or text.
function scalar(value: unknown): string | number | boolean | null {
  if (typeof value === 'string') return value.trim() ? value : null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return typeof value === 'boolean' ? value : null;
}

export function resolveSetupAssistInput(raceClass: unknown, discipline: unknown, currentSetup: unknown): {
  classId: string; schema: AssistClassSchema; discipline: AssistDiscipline; setup: Record<string, unknown>; gaps: string[];
} {
  if (!record(currentSetup) && currentSetup != null) throw new SetupAssistInputError('invalid_setup', 'The current setup must be an object.');
  const setup = record(currentSetup) ? currentSetup : {};
  const classId = typeof raceClass === 'string' ? raceClass.trim() : '';
  if (!Object.hasOwn(SETUP_ASSIST_SCHEMAS, classId)) throw new SetupAssistInputError('unsupported_class', 'Setup Assist needs a supported car class. Select your actual vehicle class and try again.');
  if (typeof setup.raceClass === 'string' && setup.raceClass.trim() && setup.raceClass.trim() !== classId) {
    throw new SetupAssistInputError('setup_class_mismatch', 'The current setup belongs to a different vehicle class. Reopen the intended setup and try again.');
  }
  const schema = SETUP_ASSIST_SCHEMAS[classId];
  if (discipline !== undefined && discipline !== null && discipline !== '' && !disciplines.includes(discipline as AssistDiscipline)) {
    throw new SetupAssistInputError('unsupported_discipline', 'This racing discipline is not supported by Setup Assist.');
  }
  if (discipline && !schema.categories.includes(discipline as AssistDiscipline)) {
    throw new SetupAssistInputError('discipline_class_mismatch', 'The racing discipline does not match this vehicle class.');
  }
  const gaps: string[] = [];
  let resolved = (discipline || schema.category) as AssistDiscipline;
  if (schema.categories.length > 1) {
    // Existing clients derive discipline from the class's primary category.
    // The actual per-setup surface takes precedence for multi-surface sheets.
    const surface = setup.surface;
    const selected = surface === 'dirt' ? 'dirt_oval' : surface === 'pavement' ? 'pavement_oval' : null;
    if (selected && schema.categories.includes(selected)) resolved = selected;
    else gaps.push('Multi-surface class: surface is not specified or recognized. The request discipline is context only; do not assume a surface-specific setup response.');
  }
  return { classId, schema, discipline: resolved, setup, gaps };
}

const trackFields: AssistFieldSchema[] = [
  { key: 'trackName', label: 'Track name', section: 'Current track and conditions' },
  { key: 'raceDate', label: 'Race date', section: 'Current track and conditions' },
  { key: 'trackShape', label: 'Track shape', section: 'Current track and conditions' },
  { key: 'trackLength', label: 'Track length', section: 'Current track and conditions' },
  { key: 'trackCondition', label: 'Selected track condition', section: 'Current track and conditions', options: [
    { value: 'heavy', label: 'Heavy / Wet' }, { value: 'tacky', label: 'Tacky' }, { value: 'rubbered-in', label: 'Rubbered In' },
    { value: 'dry-slick', label: 'Dry Slick' }, { value: 'dusty', label: 'Dusty' },
  ] },
  { key: 'temperature', label: 'Ambient temperature', unit: '°F', section: 'Current track and conditions' },
  { key: 'humidity', label: 'Relative humidity', unit: '%', section: 'Current track and conditions' },
  { key: 'windSpeed', label: 'Wind speed', unit: 'mph', section: 'Current track and conditions' },
  { key: 'windDirection', label: 'Wind direction', section: 'Current track and conditions' },
  { key: 'notes', label: 'Current setup notes', section: 'Driver notes' },
];

function suppliedField(field: AssistFieldSchema, value: string | number | boolean) {
  const selected = field.options?.find(option => option.value === String(value));
  return { key: field.key, label: field.label, section: field.section, value,
    unit: field.unit || null, ...(field.placeholder ? { input_description: field.placeholder } : {}),
    ...(selected ? { selected_option_label: selected.label } : {}),
    ...(field.legacy ? { status: 'previously_saved_class_field' } : {}) };
}

function customCarFields(setup: Record<string, unknown>, gaps: string[]) {
  let sheet: unknown = setup.onlyfast_custom_car_v1;
  try { if (typeof sheet === 'string') sheet = JSON.parse(sheet); } catch { sheet = null; }
  if (!record(sheet) || sheet.version !== 1 || !Array.isArray(sheet.sections)) {
    gaps.push('Custom Car field definitions are missing or unsupported; do not assume a chassis or its adjustment capabilities.');
    return [];
  }
  const fields: ReturnType<typeof suppliedField>[] = [];
  for (const section of sheet.sections) {
    if (!record(section) || typeof section.section_name !== 'string' || !Array.isArray(section.fields)) continue;
    for (const field of section.fields) {
      if (!record(field)) continue;
      const value = scalar(field.value);
      if (value === null) continue;
      if (typeof field.label !== 'string' || !field.label.trim()) { gaps.push('A populated Custom Car field has no label.'); continue; }
      // Labels and values define this vehicle; IDs and ordering are UI metadata.
      fields.push(suppliedField({ key: field.label, label: field.label, section: section.section_name }, value));
    }
  }
  gaps.push('Custom Car units and adjustment conventions are only those explicitly stated in the supplied field labels or values.');
  return fields;
}

export function buildSetupDetails(input: ReturnType<typeof resolveSetupAssistInput>, customFields?: unknown): string {
  const { classId, schema, discipline, setup } = input;
  const gaps = [...input.gaps];
  const fields: ReturnType<typeof suppliedField>[] = [];
  const inactive: string[] = [];
  for (const field of [...trackFields, ...schema.fields]) {
    const value = scalar(setup[field.key]);
    if (value === null) continue;
    if (field.activeWhen && setup[field.activeWhen.key] !== field.activeWhen.value) { inactive.push(field.key); continue; }
    fields.push(suppliedField(field, value));
    if (/Spring \(lbs\)/i.test(field.label)) gaps.push(`${field.key}: the schema says lbs, not a verified spring-rate unit. Do not silently convert it to lb/in.`);
  }
  if (classId === 'Custom Car') fields.push(...customCarFields(setup, gaps));

  const customKeys = new Set<string>();
  if (Array.isArray(customFields)) for (const definition of customFields) {
    if (!record(definition) || typeof definition.id !== 'string' || typeof definition.name !== 'string' || !definition.name.trim()) continue;
    const key = `custom_${definition.id}`;
    const value = scalar(setup[key]);
    if (value === null || customKeys.has(key)) continue;
    customKeys.add(key);
    fields.push(suppliedField({ key, label: definition.name, section: 'Driver-defined custom fields' }, value));
  }
  if (Object.keys(setup).some(key => /^custom_/.test(key) && key !== 'custom_fields' && scalar(setup[key]) !== null && !customKeys.has(key))) {
    gaps.push('Some custom values lack field definitions. Their meaning is unavailable; do not infer labels from internal IDs.');
  }

  const known = [...trackFields, ...schema.fields].filter(f => !f.activeWhen || setup[f.activeWhen.key] === f.activeWhen.value);
  const packet = {
    class_id: classId, class_name: schema.name, chassis_description: schema.description,
    discipline, schema_id: schema.schemaId || null,
    populated_fields: fields,
    missing_field_keys: known.filter(f => scalar(setup[f.key]) === null).map(f => f.key),
    inactive_field_keys: inactive,
    unit_metadata_absent_field_keys: fields.filter(f => f.unit === null).map(f => f.key),
    metadata_gaps: [...new Set(gaps)],
  };
  // Delimit and escape untrusted data, including custom labels and free text.
  const serialized = JSON.stringify(packet).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `Current Setup (schema-labelled supplied values):\n<SETUP_CONTEXT_UNTRUSTED_DATA>\n${serialized}\n</SETUP_CONTEXT_UNTRUSTED_DATA>`;
}
