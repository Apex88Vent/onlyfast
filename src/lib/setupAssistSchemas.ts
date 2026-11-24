// Adapt the same definitions used by the setup form. No engineering values,
// bounds, units or chassis capabilities are invented here.
import { CLASS_CONFIGS, toeOptions, rideHeightOptions, crossWeightTurnsOptions, type FieldDef } from './classConfigs.ts';
import { EXPANDED_CLASS_CONFIGS } from './setupLibrary.ts';
import type { AssistClassSchema, AssistDiscipline, AssistFieldSchema } from '../../supabase/functions/_shared/setup-assist-schema-types.ts';

export function setupAssistDisciplineForClass(id: string, setup: Record<string, unknown>): AssistDiscipline | 'unsupported' {
  const registry = { ...CLASS_CONFIGS, ...EXPANDED_CLASS_CONFIGS };
  if (!Object.prototype.hasOwnProperty.call(registry, id)) return 'unsupported';
  const config = registry[id];
  if (config.categories?.includes('pavement_oval') && setup.surface === 'pavement') return 'pavement_oval';
  if (config.categories?.includes('dirt_oval') && setup.surface === 'dirt') return 'dirt_oval';
  // Only the explicitly registered legacy dirt classes omit category metadata.
  return (config.category || 'dirt_oval') as AssistDiscipline;
}

export function buildSetupAssistSchemas(): Record<string, AssistClassSchema> {
  return Object.fromEntries(Object.entries({ ...CLASS_CONFIGS, ...EXPANDED_CLASS_CONFIGS }).map(([id, config]) => {
    const fields: AssistFieldSchema[] = [];
    const add = (field: FieldDef, section: string, prefix = '', activeWhen?: AssistFieldSchema['activeWhen'], legacy = false) => {
      const key = prefix ? `${prefix}_${field.key}` : field.key;
      const options = field.options || (field.type === 'select'
        ? field.key === 'toe' || field.key === 'front_toe' ? toeOptions
          : ['front_ride_height', 'rear_ride_height'].includes(field.key) ? rideHeightOptions : undefined
        : undefined);
      fields.push({ key, label: prefix ? `${prefix.toUpperCase()} ${field.label}` : field.label, section,
        ...(field.unit ? { unit: field.unit } : {}), ...(field.placeholder ? { placeholder: field.placeholder } : {}),
        ...(options ? { options: options.filter(option => option.value !== '') } : {}),
        ...(activeWhen ? { activeWhen } : {}), ...(legacy ? { legacy: true } : {}) });
      // This companion selector is rendered by ChassisSetupForm for legacy toe.
      if (field.key === 'toe' && field.type === 'select' && !config.extraSections.some(s => s.fields.some(f => f.key === 'toe_direction'))) {
        fields.push({ key: 'toe_direction', label: 'Toe direction', section,
          options: [{ value: 'in', label: 'In' }, { value: 'out', label: 'Out' }] });
      }
    };
    config.generalFields.forEach(f => add(f, 'General Chassis'));
    for (const prefix of ['lf', 'rf', 'lr', 'rr']) {
      const corner = prefix.endsWith('f') ? config.frontCornerFields : config.rearCornerFields;
      corner.forEach(f => add(f, `${prefix.toUpperCase()} Corner`, prefix));
      // The legacy CornerCard renders these on Heat/Main; only populated values
      // are sent. The UI does not define clockwise preload direction.
      if (!config.developmentOnly && config.layout !== 'sections' && corner.length) {
        fields.push({ key: `${prefix}_cw_turns`, label: `${prefix.toUpperCase()} Cross Weight Adjustment`,
          section: `${prefix.toUpperCase()} Corner`, unit: 'turns', options: crossWeightTurnsOptions.filter(o => o.value !== '') });
      }
    }
    config.suspensionFields.forEach(f => add(f, 'Rear-End & Drivetrain'));
    config.extraSections.forEach(s => s.fields.forEach(f => add(f, s.title, '', s.activeWhen)));
    config.legacyFields?.forEach(f => add(f, 'Previously saved class fields', '', undefined, true));
    const category = (config.category || 'dirt_oval') as AssistDiscipline; // Legacy registry contains dirt classes only.
    return [id, { name: config.name, description: config.description, category,
      categories: (config.categories || [category]) as AssistDiscipline[], ...(config.schemaId ? { schemaId: config.schemaId } : {}),
      fields: [...new Map(fields.map(f => [f.key, f])).values()] }];
  }));
}
