import { buildContext, ENGINEERING_REPOSITORY_FLAG, postgresReader, runEngineeringAssist } from '../assist.mjs';

const zones = new Map([
  ['initial-steering',0],['braking',1],['brake-release',2],['entry',3],['rotation',4],
  ['mid',5],['throttle-pickup',6],['exit',7],['straight',8],
]);
const nonHandling = new Set(['braking','turning','throttle','surface-change','neutral']);
const candidateSymptoms = new Set(['tight','loose','instability','bottoming','traction','other','perfect','braking']);
const symptomAliases = new Map([
  ['understeer','tight'],['push','tight'],['oversteer','loose'],['free','loose'],['neutral','perfect'],
]);

function readClause(clause) {
  const matched = [
    ['entry',/\b(?:entry|(?:going|getting|tight|loose) in|turn[ -]?in|on the brakes)\b/i],
    ['mid',/\b(?:mid|middle|centre|center|apex)\b/i],
    ['exit',/\b(?:exit|off|coming out|throttle|power)\b/i],
    ['straight',/\bstraight(?:away|line)?\b/i],
  ].filter(([,regex]) => regex.test(clause)).map(([phase]) => phase);
  const signs = [
    ['tight',/\b(?:push(?:es|ing)?|tight|understeer)\b/i],
    ['loose',/\b(?:loose|snap(?:s|ped)?|oversteer)\b/i],
    ['bottoming',/\b(?:bottom(?:s|ing)?|grounding|frame contact)\b/i],
    ['traction',/\b(?:wheelspin|wheel spin|loses drive)\b/i],
    ['instability',/\b(?:unstable|instability|wander(?:s)?)\b/i],
    ['perfect',/\b(?:perfect|neutral|fine|stable|good)\b/i],
  ].filter(([,regex]) => regex.test(clause)).map(([symptom]) => symptom);
  if (matched.length !== 1 || signs.length !== 1) return null;
  return {phase:matched[0],symptom:signs[0],description:clause,
    onPower:/\b(?:throttle|power)\b/i.test(clause) ? 'yes' : undefined,
    braking:/\bbrak(?:e|es|ing)\b/i.test(clause) ? 'yes' : undefined};
}

export function parseHandling(feedback = '') {
  if (typeof feedback !== 'string' || feedback.length > 1200 ||
      /\b(?:not|no|never|without|except|used to)\b/i.test(feedback)) return [];
  const clauses = feedback.trim().split(/[,;]|\b(?:then|followed by|but)\b|\band\s+(?=(?:it |the car )?(?:snap|push|loose|tight|stable))/i)
    .map(clause => clause.trim()).filter(Boolean);
  const parsed = clauses.map(readClause);
  // Only associate phases from one explicit narrative. Nothing links individual road form zones.
  if (parsed.some(item => !item) || new Set(parsed.map(item => item.phase)).size !== parsed.length) return [];
  return parsed.map(item => ({...item,group:'reported-corner'}));
}

function eventsFrom(request) {
  const events = Array.isArray(request.events) ? request.events.slice(0,24).flatMap((item,index) => {
    if (!item || !zones.has(item.stage) || typeof item.group !== 'string' || !item.group.trim() ||
        (!candidateSymptoms.has(item.observation) && !nonHandling.has(item.observation))) return [];
    return [{stage:item.stage,symptom:item.observation,group:item.group.slice(0,80),index}];
  }) : [];
  return events.sort((a,b) => zones.get(a.stage)-zones.get(b.stage) || a.index-b.index);
}

export function diagnosis(input) {
  const request = input.request || {};
  const profile = input.verifiedVehicle || {};
  const facts = profile.facts || {};
  const parsed = parseHandling(request.feedback);
  const source = Array.isArray(request.observations) ? request.observations.slice(0,12).flatMap(item => {
    if (!item || !zones.has(item.phase) || typeof item.symptom !== 'string') return [];
    const key = item.symptom.trim().toLowerCase();
    const symptom = symptomAliases.get(key) || key;
    return candidateSymptoms.has(symptom) ? [{...item,symptom}] : [];
  }) : parsed;
  const staged = eventsFrom(request);
  const asObservation = {'initial-steering':'entry',braking:'entry','brake-release':'entry',entry:'entry',
    rotation:'entry',mid:'mid','throttle-pickup':'exit',exit:'exit'};
  const observations = [...source];
  const timeline = [...staged,...source.filter(o => zones.has(o.phase)).map((o,index) => ({stage:o.phase,symptom:o.symptom,group:o.group,index}))];
  for (const event of staged) {
    const phase = asObservation[event.stage];
    if (phase && candidateSymptoms.has(event.symptom) &&
        !observations.some(item => item.phase === phase && item.group === event.group)) {
      observations.push({phase,symptom:event.symptom,group:event.group,
        braking:['braking','brake-release'].includes(event.stage) ? 'yes' : undefined,
        onPower:event.stage==='throttle-pickup' ? 'yes' : undefined});
    }
  }
  const nextInput = observations.some(item => item.phase !== 'straight') ? {...input,request:{...request,
    observations:observations.filter(item => item.phase !== 'straight')}} : input;
  let context;
  try { context = buildContext(nextInput); } catch { context = null; }
  const notes = [];
  const feedback = [request.feedback,request.whatIfQuestion].filter(Boolean).join(' ');
  if (!profile.raceClass || !profile.discipline || (request.raceClass && request.raceClass !== profile.raceClass)) notes.push('verify-class');
  if (profile.raceClass === 'Legends' && profile.discipline === 'dirt_oval' && profile.dirtLegends !== true) notes.push('verify-dirt-legends');
  if (!context && !notes.length) notes.push('clarify-phase-or-configuration');
  if (Array.isArray(request.observations) && request.observations.length !== source.length &&
      !notes.includes('clarify-phase-or-configuration')) notes.push('clarify-phase-or-configuration');
  if (profile.model === 'shaw-modified' && /\b(?:lower|bite|traction)\b/i.test(feedback) && !['high','low'].includes(facts.grip)) notes.push('measure-grip');
  if (profile.model === 'hyper-x4-x7' && !['winged','wingless'].includes(facts.wing) &&
      /\b(?:bottom\w*|compression|rubber)\b/i.test(feedback)) notes.push('verify-wing');
  if (profile.model === 'dallara-f317' && /roll[ -]cent(?:er|re)/i.test(feedback)) notes.push('obtain-matching-roll-center-documentation');
  if (profile.discipline === 'road_course' && (facts.differential === 'spool' || !facts.differential) &&
      /wheel\s?spin/i.test(feedback)) notes.push('verify-differential-and-wheel-speed');
  if (profile.discipline === 'road_course' && /throttle/i.test(feedback) && /push|tight|understeer/i.test(feedback) &&
      facts.adjustableBump && facts.adjustableBump !== 'no') notes.push('hold-conflicting-rear-damping-direction');

  const grouped = Map.groupBy(timeline.filter(item => item.group),item => item.group);
  const hypotheses = [];
  for (const [group,items] of grouped) {
    const first = items.find(item => ['initial-steering','entry','rotation','brake-release','braking'].includes(item.stage) &&
      ['tight','loose','instability','braking'].includes(item.symptom));
    const late = items.find(item => ['exit','throttle-pickup'].includes(item.stage) && ['loose','tight','traction'].includes(item.symptom));
    if (first && late) hypotheses.push({group,first:first.stage,later:late.stage,kind:'sequence',
      check:first.symptom==='tight' && late.symptom==='loose'
        ? 'Check whether extra steering from the entry push is still present at throttle pickup before interpreting loose exit.'
        : 'Compare release and initial rotation before isolating the later complaint as a separate setup fault.'});
  }
  if (timeline.some(item => item.symptom === 'surface-change')) notes.push('compare-same-surface-path');
  return {context,nextInput,timeline:timeline.toSorted((a,b) => zones.get(a.stage)-zones.get(b.stage)),
    hypotheses,notes,protectedPhases:[...new Set(observations.filter(o => o.symptom === 'perfect').map(o => o.phase))]};
}

// Only server-owned verified facts extend the Phase 1 profile. Driver text never fits hardware.
const extraFacts = ['lateralLocator','lrBrakeFloater','lrBottoming','lrCompressionAdjustable','birdcageIndexing',
  'damperConstruction','rearSpring','entryPushSeverity','bearingCarrier','wheelbaseConfig','rrRollDamper','rollDamper',
  'driveLayout','brakeSystem','tireConstruction','torqueLink','game','virtualVehicle','simGuide'];
function verifiedFacts(vehicle) {
  return Object.fromEntries(extraFacts.flatMap(key => {
    const value = vehicle?.facts?.[key];
    if (value === true || value === false) return [[key,value ? 'yes':'no']];
    return typeof value === 'string' && value.length <= 80 ? [[key,value.trim()]] : [];
  }));
}

function incompatible(metadata,facts) {
  return Object.entries(metadata.incompatible || {}).some(([key,value]) => facts[key] === value);
}

export function rankApproved(rows,observation,context,verifiedSettings = {}) {
  const result = [];
  for (const [position,row] of rows.entries()) {
    if (row.record_type === 'exclusion' || incompatible(row,observation.facts) ||
        row.disrupts?.some(phase => observation.protected.includes(phase)) ||
        (row.adjustment && !context.adjustments.includes(row.adjustment))) continue;
    const contributors = ['mechanical scope', 'matched handling and track conditions'];
    let score = (rows.length-position)*3;
    if (observation.facts.earlierSymptom && row.topic === 'sequence') {
      score += 20;
      contributors.push('earlier same-corner symptom');
    }
    if (row.adjustment && Object.hasOwn(verifiedSettings,row.adjustment) &&
        (Number.isFinite(verifiedSettings[row.adjustment]) ||
         (typeof verifiedSettings[row.adjustment] === 'string' && verifiedSettings[row.adjustment].trim()))) {
      score += 2;
      contributors.push('verified current adjustment setting');
    }
    if (row.reversible === true) { score += 2; contributors.push('reversible comparison'); }
    if (row.level >= 4 && typeof row.expected_effect === 'string' && row.expected_effect.trim()) {
      score += 2;
      contributors.push('reviewed outcome for the applicable configuration');
    }
    score += Math.max(0,3-(row.complexity ?? 3));
    if (row.action === 'observe' && observation.facts.earlierSymptom) score += 1;
    result.push({...row,score,priorityReasons:contributors});
  }
  // Ordinal SQL rank already incorporates specificity and confidence. Citation count does
  // not override mechanical fit. Prefer one direction per adjustment for this pass.
  const seen = new Set();
  return result.sort((a,b) => b.score-a.score || a.id.localeCompare(b.id)).filter(row => {
    const key = row.adjustment || row.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0,3);
}

export function phase2Reader(query,vehicle) {
  const read = postgresReader(query);
  return async options => {
    const observation = {...options.observation,facts:{...options.observation.facts,...verifiedFacts(vehicle)}};
    const rows = await read({...options,observation});
    if (!rows.length) return [];
    const {rows:metadata} = await query(
      'select * from onlyfast_engineering.phase2_priority_metadata($1,$2)',
      [rows.map(row => row.id),rows.map(row => row.rev)],options.signal);
    const byId = new Map(metadata.map(row => [row.principle_id+'@'+row.rev,row]));
    return rankApproved(rows.flatMap(row => {
      const detail = byId.get(row.id+'@'+row.rev);
      return detail ? [{...row,...detail}] : [];
    }),observation,options.context,vehicle?.settings);
  };
}

export async function runPhase2Assist(input,deps) {
  let active;
  try { active = deps.readFlag?.(ENGINEERING_REPOSITORY_FLAG) === 'true'; } catch { active = false; }
  if (!active) return runEngineeringAssist(input,{...deps,readFlag:() => 'false'});
  const plan = diagnosis(input);
  if (plan.notes.length && plan.notes.some(note => note !== 'compare-same-surface-path')) {
    return {status:'clarification',diagnosis:plan.notes,hypotheses:plan.hypotheses};
  }
  const inferred = new Set();
  const result = await runEngineeringAssist(plan.nextInput,{...deps,readFlag:() => 'true',grounded:request => deps.grounded({
    ...request,messages:[{...request.messages[0],content:request.messages[0].content+
      ' When multiple eligible actions address the same issue, explain the choice using verified equipment, phase tradeoffs, evidence and reversibility.'},
    ...request.messages.slice(1)],
  }),retrieve:async options => {
    const rows = await deps.retrieve(options);
    for (const row of rows) if (row.evidence_class === 'INFERRED') inferred.add(row.id+'@'+row.rev);
    return rows;
  }});
  if (result.status === 'grounded' && result.actions.some(action => action.classification === 'DIRECT' &&
      action.evidenceIds.some(id => inferred.has(id.slice(id.indexOf(':')+1))))) {
    return {status:'baseline',reason:'unwarranted-direct-attribution',response:await deps.existing(input.request)};
  }
  return {...result,hypotheses:plan.hypotheses};
}
