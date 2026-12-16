import { OFFROAD_FEEDBACK_KEY } from './offroadRally.ts';

export const OFFROAD_TERRAIN_FEEDBACK_KEY = 'offroad_terrain_feedback_v1';

export function offroadStageFeedbackValues(state: Record<string, string>) {
  return {
    [OFFROAD_FEEDBACK_KEY]: state[OFFROAD_FEEDBACK_KEY] ?? '',
    [OFFROAD_TERRAIN_FEEDBACK_KEY]: state[OFFROAD_TERRAIN_FEEDBACK_KEY] ?? '',
  };
}

export const OFFROAD_TERRAINS = [
  { id: 'sand_whoops', label: 'Sand Whoops', complaints: [
    'Front suspension packing', 'Rear suspension packing', 'Rear bucking', 'Front kicking', 'Porpoising',
    'Front bottoming', 'Rear bottoming', 'Excessive rebound', 'Loss of whoop rhythm', 'Poor traction',
  ] },
  { id: 'hardpack', label: 'Hardpack', complaints: [
    'Understeer', 'Oversteer', 'Poor cornering grip', 'Poor braking traction', 'Excessive body roll',
    'Suspension harshness', 'Poor acceleration traction',
  ] },
  { id: 'g_outs', label: 'G-Outs', complaints: [
    'Front bottoming', 'Rear bottoming', 'Harsh compression', 'Excessive rebound', 'Nose diving',
    'Rear kicking', 'Harsh bump stop engagement', 'Loss of vehicle stability',
  ] },
  { id: 'graded_road', label: 'Graded Road', complaints: [
    'High-speed wandering', 'Steering instability', 'Excessive body movement', 'Poor braking stability',
    'Poor acceleration traction', 'Excessive chassis pitch', 'Harshness over small bumps',
  ] },
  { id: 'silt', label: 'Silt', complaints: [
    'Front pushing', 'Rear digging in', 'Loss of momentum', 'Poor forward traction',
    'Difficulty maintaining direction', 'Excessive steering correction', 'Vehicle instability',
  ] },
  { id: 'rock_wash', label: 'Rock Wash', complaints: [
    'Front suspension deflection', 'Rear suspension deflection', 'Harshness', 'Poor suspension compliance',
    'Loss of traction', 'Front bottoming', 'Rear bottoming', 'Excessive steering feedback',
  ] },
  { id: 'technical', label: 'Technical', complaints: [
    'Understeer', 'Oversteer', 'Poor suspension articulation', 'Poor low-speed traction', 'Poor steering response',
    'Poor throttle traction', 'Excessive body movement', 'Difficulty negotiating obstacles',
  ] },
] as const;

export type OffroadTerrainId = (typeof OFFROAD_TERRAINS)[number]['id'];
export const TERRAIN_RATING_ORDER = ['not_set', 'good', 'needs_improvement', 'poor'] as const;
export type TerrainRating = (typeof TERRAIN_RATING_ORDER)[number];

export const ISSUE_CONTEXT_OPTIONS = {
  area: ['Front', 'Rear', 'Entire vehicle', 'Unknown'],
  condition: ['Acceleration', 'Braking', 'Steady throttle', 'Cornering', 'Straight line', 'Unknown'],
  speed: ['Low', 'Medium', 'High', 'All speeds', 'Unknown'],
} as const;

type IssueContext = { [Key in keyof typeof ISSUE_CONTEXT_OPTIONS]?: (typeof ISSUE_CONTEXT_OPTIONS)[Key][number] };
export interface TerrainComplaint {
  symptom: string;
  context?: IssueContext;
}
export interface TerrainAssessment {
  rating: TerrainRating;
  complaints: TerrainComplaint[];
  notes: string;
}
export type OffroadTerrainFeedback = Partial<Record<OffroadTerrainId, TerrainAssessment>>;

export const EMPTY_TERRAIN_ASSESSMENT: TerrainAssessment = { rating: 'not_set', complaints: [], notes: '' };

export function nextTerrainRating(rating: TerrainRating): TerrainRating {
  return TERRAIN_RATING_ORDER[(TERRAIN_RATING_ORDER.indexOf(rating) + 1) % TERRAIN_RATING_ORDER.length];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readChoice<T extends string>(choices: readonly T[], value: unknown) {
  return choices.find(choice => choice === value);
}

export function readOffroadTerrainFeedback(raw?: string): OffroadTerrainFeedback {
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!isRecord(value)) return {};

  const feedback: OffroadTerrainFeedback = {};
  for (const terrain of OFFROAD_TERRAINS) {
    const entry = value[terrain.id];
    if (!isRecord(entry)) continue;
    const complaints: TerrainComplaint[] = [];
    const allowed = new Set<string>([...terrain.complaints, 'Other']);
    const seen = new Set<string>();
    for (const complaint of Array.isArray(entry.complaints) ? entry.complaints : []) {
      if (!isRecord(complaint) || typeof complaint.symptom !== 'string' || !allowed.has(complaint.symptom) || seen.has(complaint.symptom)) continue;
      seen.add(complaint.symptom);
      const context = isRecord(complaint.context) ? complaint.context : {};
      const area = readChoice(ISSUE_CONTEXT_OPTIONS.area, context.area);
      const condition = readChoice(ISSUE_CONTEXT_OPTIONS.condition, context.condition);
      const speed = readChoice(ISSUE_CONTEXT_OPTIONS.speed, context.speed);
      complaints.push({ symptom: complaint.symptom, ...((area || condition || speed) && { context: {
        ...(area && { area }), ...(condition && { condition }), ...(speed && { speed }),
      } }) });
    }
    feedback[terrain.id] = {
      rating: readChoice(TERRAIN_RATING_ORDER, entry.rating) ?? 'not_set',
      complaints,
      notes: typeof entry.notes === 'string' ? entry.notes : '',
    };
  }
  return feedback;
}

export function writeOffroadTerrainFeedback(feedback: OffroadTerrainFeedback): string {
  const entries = Object.entries(feedback).filter(([, entry]) =>
    entry.rating !== 'not_set' || entry.complaints.length || entry.notes);
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : '';
}
