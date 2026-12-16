import { CLASS_10, OFFROAD_FEEDBACK_KEY, OFFROAD_RALLY, type OffroadBetaClass } from './offroadRally.ts';
import { OFFROAD_SETUP_TEMPLATES, type OffroadField } from './offroadSetupSchemas.ts';
import { EMPTY_TERRAIN_ASSESSMENT, OFFROAD_TERRAINS, OFFROAD_TERRAIN_FEEDBACK_KEY, readOffroadTerrainFeedback } from './offroadTerrainFeedback.ts';
import { calculateOffroadWeights, readAdditionalMeasurements, readTerrainProfile } from './offroadSetupValues.ts';

export interface LinkedStageRecording {
  id: string;
  setup_id: string;
  race_class: OffroadBetaClass;
  started_at: string;
  ended_at: string;
  telemetry?: {
    elapsedMs: number;
    distanceMeters: number | null;
    maxSpeedMps: number | null;
    averageSpeedMps: number | null;
    maxLateralG: number | null;
    maxAccelerationG: number | null;
    maxBrakingG: number | null;
    averageGpsAccuracyMeters: number | null;
  };
}

const sharedFields = ['trackName', 'raceDate', 'trackCondition', 'temperature', 'humidity', 'windSpeed', 'windDirection',
  'notes', OFFROAD_FEEDBACK_KEY, OFFROAD_TERRAIN_FEEDBACK_KEY] as const;

export function offroadAssistDraft(raceClass: OffroadBetaClass, state: Record<string, string>) {
  const keys = [...sharedFields, ...OFFROAD_SETUP_TEMPLATES[raceClass].sections.flatMap(section => section.fields.map(field => field.key))];
  return Object.fromEntries(keys.flatMap(key => typeof state[key] === 'string' ? [[key, state[key]]] : []));
}

// Uses the same top-level request keys as Setup Assist. The future server
// resolver can load the exact owned recordings using the stage and link IDs.
export function buildOffroadSetupAssistInput({
  raceClass, stageName, setupId, raceScheduleId, state, recordings, customFields = [],
}: {
  raceClass: OffroadBetaClass;
  stageName: string;
  setupId: string | null;
  raceScheduleId?: string;
  state: Record<string, string>;
  recordings: readonly LinkedStageRecording[];
  customFields?: readonly { name: string; value: string }[];
}) {
  const template = OFFROAD_SETUP_TEMPLATES[raceClass];
  const fields = template.sections.flatMap(section => section.fields);
  const currentSetup = Object.fromEntries(fields.flatMap(field => {
    const value = state[field.key];
    if (!value?.trim()) return [];
    const measurement = field.control === 'terrain' ? readTerrainProfile(value)
      : field.control === 'additional' ? readAdditionalMeasurements(value).filter(row => row.value.trim())
      : value;
    if (Array.isArray(measurement) && !measurement.length) return [];
    return [[field.key, measurement]];
  }));
  const feedback = readOffroadTerrainFeedback(state[OFFROAD_TERRAIN_FEEDBACK_KEY]);
  const terrainAssessments = OFFROAD_TERRAINS.map(({ id, label }) => {
    const assessment = feedback[id] ?? EMPTY_TERRAIN_ASSESSMENT;
    return { terrainId: id, terrain: label, ...assessment, assessed: assessment.rating !== 'not_set' };
  });
  const filledFields = Object.keys(currentSetup).length;
  const describeField = (field: OffroadField, group: string, corner?: string) => {
    const value = currentSetup[field.key];
    return {
      key: field.key, field: field.label, group, ...(corner && { corner }),
      unit: field.unit ?? (group.includes('Turns Out from Fully Closed') ? 'turns out from fully closed' : null),
      status: value === undefined ? 'missing' : typeof value === 'string' && /^(?:n\s*\/\s*a|not applicable)$/i.test(value.trim()) ? 'not_applicable' : 'entered',
      ...(value !== undefined && { value }),
    };
  };
  const setupSheet = template.sections.flatMap(section => (section.corners ?? [section]).flatMap(entry =>
    entry.groups.flatMap(group => group.fields.map(field => describeField(field, group.title, section.corners ? entry.title : undefined)))));
  return {
    discipline: OFFROAD_RALLY,
    raceClass,
    onlyfast_session_id: setupId,
    currentSetup,
    offroadContext: {
      template: template.id,
      event: {
        raceScheduleId: raceScheduleId || null,
        name: state.trackName || null,
        date: state.raceDate || null,
        raceSection: state.offroad_event_section || null,
      },
      stageName,
      frontSuspension: raceClass === CLASS_10 ? 'Independent Double A-Arm' : state.offroad_front_suspension || null,
      frontSuspensionDescription: state.offroad_front_suspension === 'Other' ? state.offroad_front_suspension_other || null : null,
      rearSuspension: raceClass === CLASS_10 ? 'Independent Boxed Trailing Arms' : null,
      calculatedWeights: calculateOffroadWeights(state),
      weather: { conditions: state.trackCondition || null, temperatureF: state.temperature || null, humidityPercent: state.humidity || null,
        windMph: state.windSpeed || null, windDirection: state.windDirection || null },
      setupSheet,
      customFields,
      driverFeedback: state[OFFROAD_FEEDBACK_KEY] || null,
      terrainAssessments,
      setupCompletion: { filledFields, totalFields: fields.length, percentage: Math.round(filledFields * 100 / fields.length) },
      notes: state.notes || null,
      linkedTrackTrace: setupId ? recordings
        .filter(row => row.setup_id === setupId && row.race_class === raceClass)
        .map(row => ({ recordingId: row.id, startedAt: row.started_at, endedAt: row.ended_at, telemetry: row.telemetry ?? null })) : [],
    },
  };
}
