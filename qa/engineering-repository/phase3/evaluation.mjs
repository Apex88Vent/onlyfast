import { performance } from 'node:perf_hooks';
import { isolatedBaseline } from './baseline.mjs';
import { derivedCalculations } from './scenarios.mjs';
import { scopeMatches, validateAnswer } from './validate.mjs';

export const arms=['A','B','C'];
export const rates={model:'GPT-5.4 mini',inputPerMillion:0.75,outputPerMillion:4.50};
export const estimateTokens=text=>Math.ceil(Buffer.byteLength(text,'utf8')/4);
export const estimateCost=(input,output,price=rates)=>(input*price.inputPerMillion+output*price.outputPerMillion)/1_000_000;

function priorityFor(scenario) {
  if(!['dirt_oval','pavement_oval'].includes(scenario.discipline))return {zones:scenario.targets};
  const linked=scenario.feedback.entry==='tight'&&scenario.feedback.exit==='loose';
  return {zones:scenario.targets,causalQuestion:linked?
    'Check whether steering demand from the entry push carries into exit. This is a hypothesis.':null};
}

// Testing publications are explicit fictional envelopes. No archived draft is approved for a demonstration.
const fixtures=[
  {id:'fixture-harris-link',raceClass:'Modified',discipline:'dirt_oval',manufacturer:'harris',model:'harris-2007-2015',
    domain:'real',facts:{rear:'four-link'},field:'lr_upper_four_link_setting',zone:'exit'},
  {id:'fixture-pavement-bias',raceClass:'Pavement Late Model',discipline:'pavement_oval',domain:'real',field:'brake_bias',zone:'entry'},
  {id:'fixture-moto-fork',raceClass:'Road Racing / Superbike',discipline:'motorcycle',domain:'real',facts:{front:'fork'},field:'fork_preload',zone:'entry'},
  {id:'fixture-rc-toe',raceClass:'RC Oval',discipline:'rc',domain:'rc',facts:{rear:'independent'},field:'rear_toe',zone:'exit'},
];
export function fixtureEvidence(scenario) {
  if(!['tacky','rubbered','setup'].includes(scenario.variant))return {};
  return Object.fromEntries(fixtures.filter(item=>item.raceClass===scenario.raceClass && scenario.targets.includes(item.zone) &&
    Object.hasOwn(scenario.vehicle.adjustments,item.field)).map(({id,field,zone,...scope})=>[id,{
    id,title:'Synthetic review-method worksheet',edition:'Fixture edition',pdfPage:1,pageCount:1,revision:1,latestRevision:1,
    author:'OnlyFast validation fixture',status:'approved',field,zones:[zone],directions:['change'],scope,
    supportsDirect:true,basis:'Record a single controlled change only for the scripted exercise.',
  }]));
}

function scripted(payload) {
  const {scenario,evidence,calculated,priority}=payload;
  const feedback=scenario.feedback;
  const protect=scenario.protected;
  const answer={status:'ok',raceClass:scenario.raceClass,discipline:scenario.discipline,feedback,protect,
    decision:'diagnose',text:'',actions:[],calculations:[]};
  if(protect.length===scenario.zones.length){
    answer.decision='maintain';
    answer.text='Keep the current setup. Save these settings as the baseline for this session.';
    return answer;
  }
  if(!scenario.targets.length){
    answer.decision='clarify';
    answer.text='Record handling feedback for at least one zone before choosing a setup change.';
    return answer;
  }
  const first=scenario.zones.find(z=>z.key===scenario.targets[0]).label.toLowerCase();
  answer.text=priority?.causalQuestion || 'Compare repeat runs to verify when the '+first+' complaint begins.';
  if(protect.length)answer.text+=' Preserve the reported satisfactory zones.';
  if(scenario.completeness!=='documented-fixture')answer.text+=' Confirm the installed equipment and the starting values.';
  if(calculated.length) answer.calculations=calculated.map(({id,result,units})=>({id,result,units}));
  const usable=Object.values(evidence).find(item=>scopeMatches(item.scope,scenario)&&item.zones.some(z=>scenario.targets.includes(z)));
  if(usable){
    const field=scenario.setupFields.find(item=>item.key===usable.field);
    if(field){
      const target=usable.zones.find(zone=>scenario.targets.includes(zone));
      const acknowledgement=scenario.vehicle.adjustments[usable.field].potentialZones.filter(zone=>protect.includes(zone));
      answer.decision='adjust';
      answer.actions.push({field:usable.field,target,direction:'change',mode:'DIRECT',evidenceIds:[usable.id],
        text:'Record a single controlled comparison using '+field.label.toLowerCase()+'.',
        effects:[target],acknowledged:acknowledgement,
        tradeoff:acknowledgement.length?'Compare the satisfactory zones against baseline and revert if either moves away from the reported balance.':''});
    }
  }
  return answer;
}

const legacyFor=answer=>({
  summary:answer.text,recommended_changes:answer.actions.map(action=>action.text),
  why_reasoning:[],expected_effect:[],notes_cautions:answer.actions.map(action=>action.tradeoff).filter(Boolean),
});

// A server-owned runner gets one immutable input per scenario. Only the retrieved evidence,
// deterministic outputs and diagnostic priority differ across arms. Transport remains injectable.
export function evaluationRunner({provider=scripted,retrieve=async()=>({}),bridge=isolatedBaseline(),exerciseFixtures=false}={}) {
  return async function evaluate(original) {
    const scenario=structuredClone(original);
    const results=[];
    for(const arm of arms){
      const started=performance.now();
      const retrievalStart=performance.now();
      const evidence=arm==='A'?{}:{...await retrieve(scenario),...(exerciseFixtures?fixtureEvidence(scenario):{})};
      const retrievalMs=arm==='A'?0:performance.now()-retrievalStart;
      const calcStart=performance.now();
      const calculated=arm==='C'?derivedCalculations(scenario):[];
      const calculationMs=arm==='C'?performance.now()-calcStart:0;
      let structured, inputTokens, outputTokens, tokenOrigin;
      const response=await bridge(scenario,async currentRequest=>{
        const context={scenario:structuredClone(scenario),evidence:structuredClone(evidence),
          calculated:structuredClone(calculated),priority:arm==='C'?priorityFor(scenario):null};
        const augmentation=arm==='A'?null:{evidence:Object.values(evidence).map(({id,basis,field,zones,directions})=>({id,basis,field,zones,directions})),
          calculated,priority:context.priority};
        const messages=augmentation?[...currentRequest.messages,{role:'user',content:JSON.stringify({serverEngineeringContext:augmentation})}]:currentRequest.messages;
        const result=await provider({...context,currentRequest:{...currentRequest,messages},arm});
        structured=result.answer??result;
        const measured=Boolean(result.usage&&Number.isSafeInteger(result.usage.inputTokens)&&result.usage.inputTokens>=0&&
          Number.isSafeInteger(result.usage.outputTokens)&&result.usage.outputTokens>=0);
        inputTokens=measured?result.usage.inputTokens:estimateTokens(JSON.stringify(messages));
        outputTokens=measured?result.usage.outputTokens:estimateTokens(JSON.stringify(structured));
        tokenOrigin=measured?'provided-usage':'estimated-fixture';
        return legacyFor(structured);
      });
      const check=validateAnswer(scenario,structured,{evidence});
      results.push({arm,inputHash:scenario.inputHash,modelAnswer:structured,formatted:response.suggestion,check,metrics:{
        inputTokens,outputTokens,tokenOrigin,billedCost:tokenOrigin==='provided-usage'?null:0,
        contextBytes:Buffer.byteLength(JSON.stringify(evidence))-2,retrievalMs,calculationMs,responseMs:performance.now()-started,
        projectedCost:estimateCost(inputTokens,outputTokens),
      }});
    }
    return results;
  };
}

export function livePlan(scenarios) {
  const choices={
    dirt_oval:['Dwarf Cars','Lightning Sprints','Modified','micro_sprint'],
    pavement_oval:['Pavement Late Model','Legends'],
    road_course:['GT3','road_formula_winged','road_karts'],
    motorcycle:['Road Racing / Superbike','Motocross'],
    rc:['RC Oval','RC 1/8 Buggy'],
  };
  const selected=Object.entries(choices).flatMap(([discipline,classes])=>classes.flatMap((name,index)=>{
    const pool=scenarios.filter(row=>row.discipline===discipline&&row.raceClass===name&&row.completeness==='documented-fixture');
    const one=pool.find(row=>row.targets.length===1&&row.protected.length>0);
    const two=pool.find(row=>index===0?row.protected.length===row.zones.length:row.targets.length>1);
    return [one,two].filter(Boolean).map(row=>({id:row.id,discipline,raceClass:name,feedback:row.feedback,variant:row.variant}));
  }));
  const limits={A:{input:4000,output:800},B:{input:5500,output:1000},C:{input:7000,output:1200}};
  const perArm=Object.fromEntries(arms.map(arm=>[arm,estimateCost(limits[arm].input,limits[arm].output)]));
  return {status:'projected-only',rates,selected,scenarios:selected.length,calls:selected.length*arms.length,limits,perArm,
    per1000:Object.fromEntries(arms.map(arm=>[arm,perArm[arm]*1000])),
    per10000:Object.fromEntries(arms.map(arm=>[arm,perArm[arm]*10000])),
    projectedTotal:selected.length*Object.values(perArm).reduce((a,b)=>a+b,0)};
}
