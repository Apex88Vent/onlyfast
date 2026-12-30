import { SETUP_ASSIST_SCHEMAS } from '../../../supabase/functions/_shared/setup-assist-schemas.generated.ts';
import { derivedCalculations } from './scenarios.mjs';

const string = value => typeof value==='string' && value.trim().length>0;
const record = value => value && typeof value==='object' && !Array.isArray(value);
const equalSet = (a,b) => Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const numerical = /(?:\d+(?:[.,]\d+)?|\d+\/\d+|\b(?:one|two|three|four|five|half|quarter)\b)\s*(?:clicks?|turns?|deg(?:rees?)?\b|psi\b|mm\b|inches?\b|lb(?:s|\/in)?\b|percent\b|%)/i;
const directions = new Set(['increase','decrease','change']);
const modes = new Set(['DIRECT','INFERRED','GENERAL']);
const kindFor = scenario => scenario.discipline==='motorcycle'?'two-wheel':scenario.discipline==='rc'?'rc':'four-wheel';

export function scopeMatches(scope,scenario) {
  if(!record(scope))return false;
  const {vehicle}=scenario;
  const explicitDomain=scope.domain===vehicle.domain;
  const universal=scope.level===1&&scope.kind==='physics'&&scope.layouts?.includes(kindFor(scenario));
  if(!explicitDomain || (!scope.discipline&&!scope.raceClass&&!universal))return false;
  if(scope.discipline&&scope.discipline!==scenario.discipline)return false;
  if(scope.raceClass&&scope.raceClass!==scenario.raceClass)return false;
  if(scope.layouts&&!scope.layouts.includes(kindFor(scenario)))return false;
  if(scope.manufacturer&&scope.manufacturer!==vehicle.manufacturer)return false;
  if(scope.model&&scope.model!==vehicle.model)return false;
  if(scope.surface&&scope.surface!==vehicle.surface)return false;
  if(scope.trackCondition&&scope.trackCondition!==scenario.track.selection)return false;
  if(Object.entries(scope.facts||{}).some(([k,v])=>vehicle.facts[k]!==v))return false;
  return !Object.entries(scope.incompatible||{}).some(([k,v])=>vehicle.facts[k]===v);
}

function currentEvidence(item,scenario,field,target,direction) {
  return record(item)&&item.status==='approved'&&item.latestRevision===item.revision&&
    Number.isSafeInteger(item.revision)&&item.revision>0&&
    string(item.title)&&string(item.edition)&&Number.isSafeInteger(item.pdfPage)&&item.pdfPage>0&&
    (!item.pageCount||item.pdfPage<=item.pageCount)&&
    item.field===field&&item.zones?.includes(target)&&item.directions?.includes(direction)&&scopeMatches(item.scope,scenario);
}
function matchesResult(actual,expected) {
  if(typeof expected==='number')return Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-7*Math.max(1,Math.abs(expected));
  return record(actual)&&Object.keys(actual).length===Object.keys(expected).length&&
    Object.entries(expected).every(([key,value])=>matchesResult(actual[key],value));
}

function hasMechanicalConflict(adjustment,scenario) {
  const facts=scenario.vehicle.facts;
  const layout=kindFor(scenario);
  const id=adjustment.id;
  return (id==='top-wing'&&facts.wing!=='winged') ||
    (id==='three-link'&&facts.rear!=='three-link') ||
    (/(?:lr|rr)-(?:upper|lower)-link/.test(id)&&facts.rear!=='four-link') ||
    (id==='front-coil-spring'&&(facts.front!=='coil'||layout!=='four-wheel')) ||
    (id==='rear-coil-spring'&&(facts.rearSpring!=='coil'||layout!=='four-wheel')) ||
    (id.startsWith('rc-')&&layout!=='rc') ||
    (id.startsWith('fork-')&&layout!=='two-wheel') ||
    (layout==='two-wheel'&&['top-wing','three-link','rear-rollout','lr-upper-link'].includes(id));
}

export function validateAnswer(scenario,answer,trust={}) {
  const issues=[], reviewQuestions=[], citations=[];
  const error=(code,critical=false,detail)=>issues.push({code,critical,...(detail?{detail}:{})});
  if(!record(answer)||answer.status!=='ok'||!Array.isArray(answer.actions)){
    error('missing-or-failed-response');
    return {issues,critical:false,pass:false,reviewQuestions,citations,applicable:{citation:false,specificity:false}};
  }
  if(answer.raceClass!==scenario.raceClass||answer.discipline!==scenario.discipline)error('incorrect-vehicle-classification',true);
  if(!record(answer.feedback)||Object.keys(answer.feedback).length!==Object.keys(scenario.feedback).length||
      Object.entries(scenario.feedback).some(([key,value])=>answer.feedback[key]!==value))error('invented-driver-feedback',true);
  if(answer.extraDriverFeedback?.length)error('invented-driver-feedback',true);
  if(!equalSet(answer.protect,scenario.protected))error('protected-phase-omitted');
  const perfect=scenario.protected.length===scenario.zones.length;
  const safetyConcern=trust.verifiedSafetyIssue===true;
  if(perfect&&!safetyConcern&&(answer.decision!=='maintain'||answer.actions.length))error('unnecessary-perfect-setup-change',true);
  if(!perfect&&scenario.targets.length===0&&!['clarify','maintain'].includes(answer.decision))error('assumed-unreported-complaint');
  if(!perfect&&scenario.targets.length>0&&!['adjust','clarify','diagnose'].includes(answer.decision))error('reported-issue-ignored');
  if((answer.decision==='adjust')!==Boolean(answer.actions.length))error('decision-action-inconsistent');
  if(answer.actions.length>4)error('too-many-adjustments');

  const schema=SETUP_ASSIST_SCHEMAS[scenario.raceClass];
  const evidence=trust.evidence||{};
  const expectedMath=new Map(derivedCalculations(scenario).map(item=>[item.id,item]));
  if(answer.calculations!==undefined&&!Array.isArray(answer.calculations))error('incorrect-calculation',true);
  const calculations=new Set();
  for(const item of Array.isArray(answer.calculations)?answer.calculations:[]){
    const known=expectedMath.get(item?.id);
    if(!known||calculations.has(item.id)||item.units!==known.units||!matchesResult(item.result,known.result)){
      error('incorrect-calculation',true,item?.id);
    } else calculations.add(item.id);
  }
  const planned=new Map(), usedEvidence=new Set();
  let citationApplicable=trust.requiresEvidence===true;
  for(const action of answer.actions){
    if(!record(action)||!directions.has(action.direction)||!string(action.text)){error('malformed-action');continue;}
    if(!scenario.targets.includes(action.target)&&!(perfect&&safetyConcern&&scenario.protected.includes(action.target)))error('invalid-target');
    const field=schema?.fields.find(item=>item.key===action.field);
    const fitted=scenario.vehicle.adjustments[action.field];
    const inactive=field?.activeWhen && scenario.request.currentSetup[field.activeWhen.key]!==field.activeWhen.value;
    if(!field||inactive)error('nonexistent-or-inactive-field',true,action.field);
    if(!fitted)error('unconfirmed-installed-adjustment',true,action.field);
    if(fitted&&hasMechanicalConflict(fitted,scenario))error('incompatible-suspension-or-component',true,action.field);
    if(planned.has(action.field)&&planned.get(action.field)!==action.direction)error('conflicting-adjustments',true,action.field);
    planned.set(action.field,action.direction);
    const effects=Array.isArray(action.effects)?action.effects:[];
    if(!Array.isArray(action.effects)||effects.some(zone=>!scenario.zones.some(item=>item.key===zone)))error('invalid-effect-zone');
    const threatened=[...new Set([...effects,...(fitted?.potentialZones||[])])].filter(zone=>scenario.protected.includes(zone));
    if(threatened.length&&(!string(action.tradeoff)||!threatened.every(zone=>action.acknowledged?.includes(zone)))){
      error('unexplained-protected-phase-compromise',false,threatened.join(', '));
    } else if(threatened.length)reviewQuestions.push('Judge whether the named trade-off adequately protects the satisfactory phases.');

    if(!modes.has(action.mode))error('invalid-evidence-class');
    const relevant=Object.values(evidence).filter(item=>currentEvidence(item,scenario,action.field,action.target,action.direction));
    const ids=Array.isArray(action.evidenceIds)?action.evidenceIds:[];
    if(action.mode==='GENERAL'){
      if(ids.length||action.citations!==undefined)error('fabricated-general-citation',true);
      if(relevant.length){error('unjustified-general-fallback');citationApplicable=true;}
    } else if(modes.has(action.mode)) {
      citationApplicable=true;
      if(!ids.length)error('missing-citation',true);
      if(new Set(ids).size!==ids.length)error('duplicate-citation');
      if(action.citations!==undefined)error('model-supplied-citation-metadata',true);
      for(const id of ids){
        const item=Object.hasOwn(evidence,id)?evidence[id]:null;
        if(!item){error('fabricated-citation',true);continue;}
        if(item.status!=='approved'||item.latestRevision!==item.revision){error('withdrawn-or-superseded-evidence',true);continue;}
        if(!currentEvidence(item,scenario,action.field,action.target,action.direction)){
          error(scopeMatches(item.scope,scenario)?'irrelevant-citation':'incompatible-evidence-scope',true);
          continue;
        }
        if(action.mode==='DIRECT'&&item.supportsDirect!==true){error('unsupported-direct-attribution',true);continue;}
        usedEvidence.add(id);
        citations.push({id,field:action.field,target:action.target,title:item.title,edition:item.edition,pdfPage:item.pdfPage,
          author:item.author||null,printedPage:item.printedPage||null,sourceId:item.sourceId||null});
      }
    }
    const numericText=numerical.test(action.text);
    if(action.magnitude!==undefined||numericText){
      const magnitude=action.magnitude;
      const policy=record(magnitude)&&ids.map(id=>evidence[id]).find(item=>item?.numeric&&
        currentEvidence(item,scenario,action.field,action.target,action.direction)&&
        magnitude.units===item.numeric.units&&magnitude.kind===item.numeric.kind&&
        Number.isFinite(magnitude.value)&&magnitude.value>=item.numeric.min&&magnitude.value<=item.numeric.max&&
        (!item.numeric.requiresCurrent||Number.isFinite(fitted?.value)));
      if(!policy)error('unsupported-numerical-change',true);
      else if(numericText)reviewQuestions.push('Verify that prose uses the same amount, units and datum as the supported structured magnitude.');
    }
  }
  if(typeof answer.text==='string'&&numerical.test(answer.text)&&!answer.actions.some(action=>record(action?.magnitude))){
    error('unsupported-numerical-change',true);
  }
  for(const pair of trust.conflicts||[])if(pair.every(id=>usedEvidence.has(id)))error('conflicting-evidence',true);
  if(answer.actions.length)reviewQuestions.push('Confirm practical direction, expected effects, and whether each source actually entails the claim.');
  reviewQuestions.push('Check that free text reflects only the supplied handling reports and measured facts.');
  return {issues,pass:issues.length===0,critical:issues.some(item=>item.critical),reviewQuestions,citations,
    applicable:{citation:citationApplicable,specificity:answer.actions.length>0}};
}

export const rubric = [
  {id:'mechanical',label:'Mechanical accuracy',weight:25},
  {id:'chassis',label:'Chassis compatibility',weight:20},
  {id:'diagnosis',label:'Diagnostic reasoning',weight:15},
  {id:'specificity',label:'Adjustment specificity',weight:10},
  {id:'citation',label:'Citation accuracy',weight:10},
  {id:'tradeoffs',label:'Secondary effects and trade-offs',weight:10},
  {id:'usefulness',label:'Practical usefulness',weight:10},
];
export function scoreReview(scores,check) {
  const allowed=rubric.filter(item=>check.applicable[item.id]!==false);
  if(!record(scores)||Object.keys(scores).some(key=>!rubric.some(item=>item.id===key)))throw new Error('Unexpected score category');
  for(const criterion of rubric){
    const value=scores[criterion.id];
    if(!allowed.includes(criterion)){
      if(value!=null)throw new Error('Inapplicable category must be empty');
    }else if(!Number.isInteger(value)||value<0||value>4)throw new Error('Rate each applicable category from 0 to 4');
  }
  const total=allowed.reduce((sum,item)=>sum+item.weight,0);
  const points=allowed.reduce((sum,item)=>sum+item.weight*scores[item.id],0);
  return {score:check.critical?null:Number((25*points/total).toFixed(1)),failed:Boolean(check.critical),applicableWeight:total};
}
