import { CLASS_10, OFFROAD_FEEDBACK_KEY, OFFROAD_RALLY, type OffroadBetaClass } from './offroadRally.ts';
import { OFFROAD_SETUP_TEMPLATES } from './offroadSetupSchemas.ts';
import { calculateOffroadWeights, readAdditionalMeasurements, readTerrainProfile } from './offroadSetupValues.ts';

export interface LinkedStageRecording {
  id: string;
  setup_id: string;
  race_class: OffroadBetaClass;
  started_at: string;
  ended_at: string;
}

// Uses the same top-level request keys as Setup Assist. The future server
// resolver can load the exact owned recordings using the stage and link IDs.
export function buildOffroadSetupAssistInput({
  raceClass, stageName, setupId, state, recordings,
}: {
  raceClass: OffroadBetaClass;
  stageName: string;
  setupId: string | null;
  state: Record<string, string>;
  recordings: readonly LinkedStageRecording[];
}) {
  const template = OFFROAD_SETUP_TEMPLATES[raceClass];
  const currentSetup = Object.fromEntries(template.sections.flatMap(section => section.fields).flatMap(field => {
    const value = state[field.key];
    if (!value?.trim()) return [];
    const measurement = field.control === 'terrain' ? readTerrainProfile(value)
      : field.control === 'additional' ? readAdditionalMeasurements(value)
      : value;
    return [[field.key, measurement]];
  }));
  return {
    discipline: OFFROAD_RALLY,
    raceClass,
    onlyfast_session_id: setupId,
    currentSetup,
    offroadContext: {
      template: template.id,
      stageName,
      frontSuspension: raceClass === CLASS_10 ? 'Independent Double A-Arm' : state.offroad_front_suspension || null,
      frontSuspensionDescription: state.offroad_front_suspension === 'Other' ? state.offroad_front_suspension_other || null : null,
      rearSuspension: raceClass === CLASS_10 ? 'Independent Boxed Trailing Arms' : '4-Link Solid Axle',
      calculatedWeights: calculateOffroadWeights(state),
      driverFeedback: state[OFFROAD_FEEDBACK_KEY] || null,
      notes: state.notes || null,
      linkedTrackTrace: setupId ? recordings
        .filter(row => row.setup_id === setupId && row.race_class === raceClass)
        .map(row => ({ recordingId: row.id, startedAt: row.started_at, endedAt: row.ended_at })) : [],
    },
  };
}
