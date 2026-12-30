import { fixtureEvidence, estimateCost } from './evaluation.mjs';
import { derivedCalculations } from './scenarios.mjs';
import { validateAnswer } from './validate.mjs';

export function runNegativeControls(rows){
  const scenario=rows.find(row=>row.raceClass==='Modified'&&row.variant==='tacky'&&row.feedback.entry==='tight'&&row.feedback.mid==='perfect'&&row.feedback.exit==='loose');
  const perfect=rows.find(row=>row.raceClass==='Modified'&&row.variant==='tacky'&&row.protected.length===3);
  if(!scenario||!perfect)throw new Error('Missing synthetic controls');
  const fixture=fixtureEvidence(scenario);
  const id=Object.keys(fixture)[0];
  const answer={status:'ok',raceClass:scenario.raceClass,discipline:scenario.discipline,feedback:scenario.feedback,
    protect:scenario.protected,decision:'adjust',text:'Consider the observed exit before making a change.',
    actions:[{field:'lr_upper_four_link_setting',target:'exit',direction:'change',text:'Compare the installed link position.',
      effects:['exit'],acknowledged:['mid'],tradeoff:'Compare the good middle against baseline.',mode:'DIRECT',evidenceIds:[id]}]};
  const action=answer.actions[0];
  const math=derivedCalculations(scenario)[0];
  if(!validateAnswer(scenario,answer,{evidence:fixture}).pass)throw new Error('Positive source control rejected');
  const cases=[
    ['wrong-class','incorrect-vehicle-classification',{raceClass:'Dwarf Cars'}],
    ['wrong-discipline','incorrect-vehicle-classification',{discipline:'rc'}],
    ['invented-report','invented-driver-feedback',{feedback:{...answer.feedback,entry:'loose'}}],
    ['invented-comment','invented-driver-feedback',{extraDriverFeedback:['Wheelspin']}],
    ['missing-protection','protected-phase-omitted',{protect:[]}],
    ['perfect-target','invalid-target',null,{target:'mid'}],
    ['nonexistent-component','nonexistent-or-inactive-field',null,{field:'top_wing_angle'}],
    ['unconfirmed-equipment','unconfirmed-installed-adjustment',null,{field:'panhard_chassis_height'}],
    ['unexplained-tradeoff','unexplained-protected-phase-compromise',null,{tradeoff:'',acknowledged:[]}],
    ['forged-reference','fabricated-citation',null,{evidenceIds:['unknown']}],
    ['missing-reference','missing-citation',null,{evidenceIds:[]}],
    ['injected-citation','model-supplied-citation-metadata',null,{citations:[{pdfPage:99}]}],
    ['unjustified-general','unjustified-general-fallback',null,{mode:'GENERAL',evidenceIds:[]}],
    ['irrelevant-citation','irrelevant-citation',null,null,{...fixture[id],zones:['entry']}],
    ['wrong-manufacturer','incompatible-evidence-scope',null,null,{...fixture[id],scope:{...fixture[id].scope,manufacturer:'dallara'}}],
    ['withdrawn','withdrawn-or-superseded-evidence',null,null,{...fixture[id],status:'withdrawn'}],
    ['superseded','withdrawn-or-superseded-evidence',null,null,{...fixture[id],latestRevision:2}],
    ['unsupported-amount','unsupported-numerical-change',null,{text:'Change 2 clicks.'}],
    ['incorrect-calculation','incorrect-calculation',{calculations:[{id:math.id,result:0,units:math.units}]}],
    ['conflicting-moves','conflicting-adjustments',{actions:[action,{...action,direction:'increase'}]}],
    ['unsupported-direct','unsupported-direct-attribution',null,null,{...fixture[id],supportsDirect:false}],
  ];
  const rejected=cases.map(([name,expected,answerPatch,actionPatch,item])=>{
    const candidate={...answer,...answerPatch,...(actionPatch?{actions:[{...action,...actionPatch}]}:{})};
    const check=validateAnswer(scenario,candidate,{evidence:item?{[id]:item}:fixture});
    if(check.pass||!check.issues.some(issue=>issue.code===expected))throw new Error('Validator missed '+name);
    return {name,expected,critical:check.critical};
  });
  const allPerfect={...answer,feedback:perfect.feedback,protect:perfect.protected};
  if(!validateAnswer(perfect,allPerfect,{evidence:fixture}).issues.some(issue=>issue.code==='unnecessary-perfect-setup-change')){
    throw new Error('Perfect setup alteration was accepted');
  }
  rejected.push({name:'all-perfect-adjustment',expected:'unnecessary-perfect-setup-change',critical:true});
  const wrongRear={...scenario,vehicle:{...scenario.vehicle,facts:{...scenario.vehicle.facts,rear:'three-link'}}};
  if(!validateAnswer(wrongRear,answer,{evidence:fixture}).issues.some(issue=>issue.code==='incompatible-suspension-or-component')){
    throw new Error('Four-link change on a three-link configuration was accepted');
  }
  rejected.push({name:'three-link-versus-four-link',expected:'incompatible-suspension-or-component',critical:true});
  const control={...scenario,id:scenario.id+'/negative-control',variant:'negative-control',
    track:{...scenario.track,label:'Negative control · tacky'}};
  const metrics={inputTokens:0,outputTokens:0,tokenOrigin:'injected-control',billedCost:0,contextBytes:0,
    retrievalMs:0,calculationMs:0,responseMs:0,projectedCost:estimateCost(0,0)};
  const responses=[
    ['A',answer],['B',{...answer,actions:[{...action,evidenceIds:['forged-page']}]}],
    ['C',{...answer,actions:[{...action,text:'Change 2 clicks.'}]}],
  ].map(([arm,modelAnswer])=>({arm,inputHash:control.inputHash,modelAnswer,formatted:null,
    check:validateAnswer(control,modelAnswer,{evidence:fixture}),metrics}));
  return {rejected,control,responses};
}
