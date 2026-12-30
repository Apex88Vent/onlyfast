import { corpusDrafts } from './catalog.mjs';

const dirt = 'dirt_oval';
const road = 'road_course';
const fitted = (id,model,race_class,discipline,required_facts = {}) => ({ level:5, classification:'chassis_model',
  scope:[{manufacturer_id:id,model_id:model,race_class,discipline,required_facts}] });
const component = (required_facts,discipline) => ({level:6,classification:'component',scope:[{required_facts,discipline}]});
const narrow = (profile,required_facts, extra = {}) => ({...profile,scope:profile.scope.map(scope => ({
  ...scope,...extra,required_facts:{...scope.required_facts,...required_facts},
}))});
const harris = fitted('harris','harris-2007-2015','Modified',dirt,{rear:'four-link'});
const shaw = fitted('larry-shaw','shaw-modified','Modified',dirt,{rear:'four-link'});
const x = fitted('hyper','hyper-x4-x7','micro_sprint',dirt,{rear:'wishbone'});
const hyper = fitted('hyper','hyper-lightning','Lightning Sprints',dirt);
const f308 = fitted('dallara','dallara-f308','road_formula_winged',road);
const profiles = {
  physics:{level:1,classification:'universal',scope:[{}]},
  race:{level:2,classification:'universal',scope:[{}]},
  road:{level:3,classification:'discipline',scope:[{discipline:road}]},
  roadDriver:{level:3,classification:'driver_technique',scope:[{discipline:road}]},
  kart:{level:4,classification:'class',scope:['road_karts','Shifter Kart','Clutch Kart'].map(race_class => ({discipline:road,race_class}))},
  proto:{level:4,classification:'class',scope:['Prototype','road_prototypes'].map(race_class => ({discipline:road,race_class}))},
  rc:{level:4,classification:'class',domain:'rc',scope:[{discipline:'rc',race_class:'RC Oval',surface:'dirt'}]},
  sim:{level:3,classification:'simulation',domain:'simulation',scope:[{}]},
  simLate:{level:4,classification:'simulation',domain:'simulation',scope:[
    {discipline:'pavement_oval',race_class:'Pavement Late Model',required_facts:{game:'iracing',virtualVehicle:'asphalt-super-late-model'}},
  ]},
  simGuide:{level:6,classification:'simulation',domain:'simulation',scope:[{required_facts:{game:'iracing',simGuide:'oval-crew-chief-v5'}}]},
  legacy:fitted('hyper','hyper-2002-06','micro_sprint',dirt,{front:'torsion',wing:'wingless'}),
  swift:fitted('swift','swift-014-a','road_formula_winged',road),
  harris,shaw,x,f308,
  harrisJ:narrow(harris,{lateralLocator:'j-bar'}),
  harrisPull:narrow(harris,{torqueLink:'pull-bar'}),
  harrisCoil:narrow(harris,{rearSpring:'coil'}),
  xWinged:narrow(x,{wing:'winged'}),
  xWingless:narrow(x,{wing:'wingless'}),
  xRollShock:narrow(x,{wing:'winged',rrRollDamper:'yes'}),
  xShort:narrow(x,{wheelbaseConfig:'short',bearingCarrier:'x7'}),
  xCarrier:narrow(x,{bearingCarrier:'x7'}),
  hyperWing:narrow(hyper,{wing:'winged'}),
  f308Wing:narrow(f308,{wing:'winged'}),
  f317:fitted('dallara','dallara-f317','road_formula_winged',road),
  rollDamper:component({rollDamper:'yes'}),
  brakeData:component({pressureChannel:'yes'},road),
  solid:component({axle:'solid'}),
  shaftDrive:component({driveLayout:'live-axle-shaft'}),
  solidPanhard:component({axle:'solid',lateralLocator:'panhard'}),
  truckArm:component({rear:'truck-arm'}),
  protoFloor:{level:6,classification:'component',scope:['Prototype','road_prototypes'].map(race_class => ({
    discipline:road,race_class,required_facts:{floor:'ground-effect'},
  }))},
  dualGps:component({heading:'dual'}),
  penske:component({damper:'Penske'}),
  balanceBar:component({brakeSystem:'balance-bar'}),
};
profiles.rcFoam = {...narrow(profiles.rc,{tireConstruction:'foam'}),level:6,classification:'component'};

export const extraTopics = {
  platform:['instant-center'],
  suspension:['axle-location','shaft-speed','droop','ackermann'],
  tires:['tire-construction','tire-compound','track-evolution'],
  braking_and_drive:['gearing','traction'],
};

// Existing Phase 1 claims take precedence where a new wording covers the same proposition.
export const corpusDuplicates = {
  'legacy-corner-datum':'extracted-011',
  'roll-center-migration-force':'extracted-004',
  'f317-axle-specific-spring':'archive-029',
};

const detailByKey = {
  'x-wingless-heavy-platform':{effects:{exit:'May free exit in heavy conditions.'},conditions:{track_condition:'heavy'},type:'procedure'},
  'x-wingless-cross-stiffness':{effects:{middle:'Field check of slick-track support.'},conditions:{track_condition:'dry-slick'},type:'diagnosis'},
  'harris-exit-spring-options':{effects:{exit:'The guide lists two alternative ways to tighten exit.'},conditions:{phase:'exit',symptom:'loose'},type:'diagnosis'},
  'shaw-rr-lower-raise':{effects:{entry:'Freer',middle:'Freer',exit:'Freer'},type:'diagnosis'},
  'shaw-lr-upper-direction-trade':{effects:{entry:'Freer',exit:'Tighter'},type:'diagnosis'},
  'exit-bind-steering':{effects:{acceleration:'Continued steering demand may reduce available acceleration.'},type:'diagnosis',evidence:'INFERRED'},
  'penske-rebound-packing':{effects:{secondary:'Reduced travel available for the next bump.'},type:'diagnosis'},
  'harris-jbar-entry':{conditions:{phase:'entry',symptom:'tight'},effects:{entry:'Inspect support and side grip before changing angle.',middle:'Potential balance effect.'},type:'diagnosis'},
  'harris-pull-bar-launch':{conditions:{phase:'exit',symptom:'traction'},effects:{exit:'Potentially greater initial launch.',acceleration:'Potentially less sustained drive farther down the straight.'},type:'diagnosis'},
  'braking-instability-pattern':{conditions:{phase:'entry',symptom:'instability'},type:'diagnosis'},
  'early-apex-unwind':{conditions:{phase:'exit'},effects:{exit:'Earlier unwind may clarify whether exit was line-limited.'},type:'diagnosis',evidence:'INFERRED'},
  'rc-caster-kickup-convention':{units:['degrees']},
  'f308-castor-reference':{units:['degrees']},
  'driver61-damper-increase-hold':{type:'exclusion'},
  'driver61-damper-soften-hold':{type:'exclusion'},
};

// Technical applicability was interpreted independently from the attachment's prose.
// Keys map to specific baseline records when no distinct proposition is added.
export const supplementDecisions = {
  'P2A-01':{status:'refinement',target:'archive-058',note:'Same small-oval RF/LR change. Preserve middle and exit emphasis as a review refinement.'},
  'P2A-02':{status:'new',id:'hyper-large-diagonal',topic:'diagonal',profile:narrow(profiles.hyperWing,{track:'large'},{phase:'entry',symptom:'loose'}),
    component:'cross-weight',adjustment:'lf-rr-diagonal',action:'increase',effects:{entry:'May tighten entry.'}},
  'P2A-03':{status:'new',id:'hyper-monotube-corner-force',topic:'damper',profile:narrow(profiles.hyperWing,{damperConstruction:'monotube'}),
    component:'shock gas spring',effects:{secondary:'Static corner support can change while the installed spring rate stays the same.'}},
  'P2A-04':{status:'new',id:'x-winged-lr-compression-travel',topic:'lr-travel',
    profile:narrow(profiles.xWinged,{lrBottoming:'yes',lrCompressionAdjustable:'yes'},{phase:'entry',symptom:'bottoming'}),
    component:'left rear damper',adjustment:'lr-compression',action:'increase',effects:{entry:'May prevent repeated contact.'},
    note:'Adds an adjustment direction to the existing travel inspection on archive-019. Keep both separate.'},
  'P2A-05':{status:'new',id:'x-winged-lr-rubber-exclusion',topic:'bump-gap',profile:narrow(profiles.xWinged,{}, {phase:'entry'}),
    component:'left rear bump rubber',type:'exclusion',incompatible:{wing:'wingless'}},
  'P2A-06':{status:'new',id:'x-winged-rf-loading',topic:'diagonal',profile:narrow(profiles.xWinged,{entryPushSeverity:'mild'}, {phase:'entry',symptom:'tight'}),
    component:'corner load',adjustment:'rf-load',action:'increase',effects:{entry:'May help turn-in rotation.'}},
  'P2A-07':{status:'new',id:'harris-brake-floater-drop',topic:'axle-location',profile:narrow(harris,{lrBrakeFloater:'yes'}, {phase:'entry',symptom:'braking'}),
    component:'left rear brake floater',effects:{braking:'Changes how much the suspension drops under braking.'}},
  'P2A-08':{status:'new',id:'shaw-index-entry-exit',topic:'rear-steer',profile:narrow(shaw,{birdcageIndexing:'yes'}),
    component:'left rear birdcage',adjustment:'lr-birdcage-index',action:'change',effects:{entry:'Freer',exit:'Tighter'},disrupts:['entry','exit'],complexity:3},
  'P2A-09':{status:'new',id:'shaw-index-free-exit',topic:'rear-steer',profile:narrow(shaw,{birdcageIndexing:'yes'}, {phase:'exit',symptom:'tight'}),
    component:'left rear birdcage',adjustment:'lr-birdcage-index',action:'change',effects:{entry:'Relatively little change',exit:'Freer'},disrupts:['exit'],complexity:3},
  'P2A-10':{status:'new',id:'slow-wheel-recovery',topic:'rebound',profile:component({damperConstruction:'conventional',bumps:'yes'},road),type:'diagnosis'},
  'P2A-11':{status:'new',id:'harsh-initial-bump',topic:'compression',profile:component({damperConstruction:'conventional',bumps:'yes'},road),type:'diagnosis'},
  'P2A-12':{status:'new',id:'after-bump-oscillation',topic:'damper',profile:component({damperConstruction:'conventional',bumps:'yes'},road),type:'diagnosis'},
  'P2A-13':{status:'duplicate',target:'extracted-020',note:'Same source page and differential wear diagnosis. Review the more specific wheelspin context and mechanical differential gate with the existing draft.'},
  'P2A-14':{status:'support',target:'archive-064',note:'Same publication and toe relationship. Page 9 is supporting mechanism for the page 10 rule, with no extra independent vote.'},
};

export function normalized(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

export function anchorReference(archive,work,page,anchor) {
  const edition = archive.current.get(work);
  const content = archive.indexed.get(work)?.get(page);
  if (!edition || !Number.isSafeInteger(page) || page < 1 || page > edition.pages || !content ||
      typeof anchor !== 'string' || !normalized(anchor) || !normalized(content.body).includes(normalized(anchor))) {
    throw new Error(`Missing canonical anchor at ${work}:${page} (${anchor})`);
  }
  return {edition_id:'pdf-'+edition.sha256,pdf_page:page,anchor_found:true,locator:anchor};
}

function record(id, topic, profile, ref, basis, mechanism, tradeoffs, detail = {}) {
  const scope = profile.scope.map(item => ({ ...item,...detail.conditions }));
  return {
    draft:{ principle_id:'p2-'+id,rev:1,topic_id:topic,classification:profile.classification,domain:profile.domain || 'real',
      basis,mechanism,expected_effect:detail.expected,tradeoffs,scope,evidence:[ref],
      adjustment:detail.adjustment,action:detail.action || 'observe',disrupts:detail.disrupts || [] },
    detail:{ principle_id:'p2-'+id,rev:1,level:profile.level,evidence_class:detail.evidence || 'DIRECT',
      record_type:detail.type || (detail.action ? 'adjustment' : 'principle'),component:detail.component || topic,
      effects:detail.effects || {},incompatible:detail.incompatible || {},units:detail.units || [],
      complexity:detail.complexity,reversible:detail.reversible,family:detail.family || topic },
  };
}

// Review statements are inputs, distinct from instructions. The checked manifest and mapping control intake.
export function prepareDrafts(archive,review) {
  for (const [work,source] of Object.entries(review.sources)) {
    const edition = archive.current.get(work);
    if (!edition || source.sha256 !== edition.sha256 || source.pages !== edition.pages || source.file !== edition.file) {
      throw new Error('Supplement references a different canonical edition for '+work);
    }
  }
  const records = [];
  const duplicateCorpus = [];
  for (const [work,page,entries] of corpusDrafts) for (const [id,topic,profile,anchor,basis,mechanism,caution] of entries) {
    const ref = anchorReference(archive,work,page,anchor);
    if (Object.hasOwn(corpusDuplicates,id)) duplicateCorpus.push({id,target:corpusDuplicates[id],ref});
    else records.push(record(id,topic,profiles[profile],ref,basis,mechanism,caution,detailByKey[id]));
  }
  const supplement = [];
  for (const item of review.candidates) {
    const decision = supplementDecisions[item.id];
    if (!decision || supplement.some(row => row.id === item.id)) throw new Error('Unmapped or repeated supplemental candidate '+item.id);
    const {work,pdf_page,locator} = item.source;
    if (!Object.hasOwn(review.sources,work)) throw new Error('Supplemental candidate must cite an inventoried edition');
    const ref = anchorReference(archive,work,pdf_page,locator);
    const target = decision.target || 'p2-'+decision.id;
    if (decision.status === 'new') {
      records.push(record(decision.id,decision.topic,decision.profile,ref,item.principle,
        null,item.editorial_limit,decision));
    }
    supplement.push({id:item.id,edition_id:ref.edition_id,pdf_page,principle_id:target,
      disposition:decision.status,editorial_note:[item.editorial_limit,decision.note].filter(Boolean).join(' '),
      validation:'indexed-anchor',locator});
  }
  if (supplement.length !== Object.keys(supplementDecisions).length) throw new Error('Supplemental review set is incomplete');
  return {records,supplement,duplicateCorpus};
}
