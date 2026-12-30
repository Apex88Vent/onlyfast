import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { calculate, calculations } from '../qa/engineering-repository/phase2/calculations.mjs';
import { diagnosis, parseHandling, phase2Reader, rankApproved, runPhase2Assist } from '../qa/engineering-repository/phase2/diagnosis.mjs';
import { evaluateCases } from '../qa/engineering-repository/phase2/evaluation.mjs';
import { decideReview, reviewQueue, reviewRecord, reviseRecord } from '../qa/engineering-repository/phase2/repository.mjs';
import { scanCorpus } from '../qa/engineering-repository/phase2/corpus.mjs';
import { recoverOcr, searchRecovery } from '../qa/engineering-repository/phase2/ocr.mjs';
import { addDrafts, addPages, hash, initializeCatalog } from '../qa/engineering-repository/intake.mjs';
import { sandbox } from '../qa/engineering-repository/sandbox.mjs';

const baseline = { suggestion:'Existing Setup Assist' };
const near = (actual,expected) => assert.ok(Math.abs(actual-expected)<=1e-6*Math.max(1,Math.abs(expected)),String(actual));
const loads = {lfN:1000,rfN:1200,lrN:1500,rrN:1300};
const formulaCases = [
  ['corner-percentages',loads,{front:44,rear:56}],
  ['cross-weight',loads,54],
  ['rear-bite',{lrN:loads.lrN,rrN:loads.rrN},200],
  ['rollout-stagger',{rightM:1.8,leftM:1.9},-0.1],
  ['spring-travel-ratio',{springTravelM:0.03,wheelTravelM:0.06},0.5],
  ['effective-wheel-rate',{springRateNPerM:40000,ratio:2,convention:'wheel/spring'},10000],
  ['spring-frequency',{wheelRateNPerM:4*Math.PI**2*100,sprungMassKg:100},1],
  ['equal-spring-roll-stiffness',{springRateNPerM:500*4.4482216152605/0.0254,spacingM:48*0.0254},
    837.7580409572781*1.3558179483314*180/Math.PI],
  ['longitudinal-load-transfer',{massKg:1000,accelerationMps2:-4,cgHeightM:0.5,wheelbaseM:2},-1000],
  ['lateral-load-transfer',{massKg:900,accelerationMps2:6,cgHeightM:0.4,trackM:1.6},1350],
  ['cg-relocation',{componentKg:20,moveM:-1,vehicleKg:1000},-0.02],
  ['brake-force-split',{totalN:1000,frontFraction:0.65},{front:650,rear:350}],
  ['aerodynamic-force',{densityKgPerM3:1.25,airSpeedMps:40,areaM2:1,coefficient:-1},-1000],
  ['gearing-speed',{engineRpm:3600,rollingRadiusM:0.25,gearReduction:2,finalDriveReduction:3},5*Math.PI],
];
for (const [id,input,answer] of formulaCases) test('deterministic calculation: '+id,() => {
  const result = calculate(id,input);
  if (typeof answer === 'number') near(result.result,answer);
  else for (const [key,value] of Object.entries(answer)) near(result.result[key],value);
  assert.equal(result.units,calculations[id].units);
  assert.ok(result.reference.pdfPage>0);
});

test('calculation conventions are explicit and malformed, incomplete and impossible inputs fail', () => {
  assert.equal(calculate('effective-wheel-rate',{springRateNPerM:40000,ratio:0.5,convention:'spring/wheel'}).result,10000);
  for (const args of [
    ['gearing-speed',{engineRpm:100,rollingRadiusM:0.5,gearReduction:0,finalDriveReduction:3}],
    ['cross-weight',{...loads,lrN:'1500'}],
    ['corner-percentages',{lfN:0,rfN:0,lrN:0,rrN:0}],
    ['brake-force-split',{totalN:100,frontFraction:1.1}],
    ['effective-wheel-rate',{springRateNPerM:100,ratio:1}],
    ['effective-wheel-rate',{springRateNPerM:100,ratio:1,convention:'unspecified'}],
    ['aerodynamic-force',{densityKgPerM3:1.25,airSpeedMps:Infinity,areaM2:1,coefficient:1}],
  ]) assert.throws(() => calculate(...args),RangeError);
});

test('full-page scan accounts for held material, absent text, and all qualifying passages', () => {
  const archive = {current:new Map([['A',{sha256:'a',pages:3}],['B1-01',{sha256:'b',pages:1}]]),indexed:new Map([
    ['A',new Map([[1,{body:'If bumps increase, measure rebound travel. Compare track width if the geometry changes.'}],
      [3,{body:'Plain page without mechanical content.'}]])],
    ['B1-01',new Map([[1,{body:'The heading lists the increase in spring rate and the procedure for roll stiffness.'}]])],
  ])};
  const scan = scanCorpus(archive);
  assert.deepEqual(scan.pages.map(page => page.disposition),['review-leads','no-text','no-rule-hit','metadata-only']);
  assert.equal(scan.leads.length,2);
  assert.ok(scan.leads.every(lead => lead.edition_id==='pdf-a'));
});

test('recovery OCR requires exact edition bytes and leaves the original page and review state intact', async t => {
  const db = await sandbox();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../qa/engineering-repository/phase2/schema.sql',import.meta.url),'utf8'));
  await db.exec("insert into onlyfast_engineering.work (id,title) values ('ocr','Synthetic OCR');");
  const digest = hash('fixture PDF');
  await db.query("insert into onlyfast_engineering.edition(id,work_id,sha256,page_count,source_domain) values('ocr','ocr',$1,1,'real')",[digest]);
  await addPages(db,[{edition_id:'ocr',page_count:1,pdf_page:1,body:null,extraction:'missing'}]);
  await db.exec("insert into onlyfast_engineering.phase2_page_scan values('ocr',1,'no-text','{}',0)");
  const row = {work:'ocr',page:1,sha256:digest,text:'A synthetic recovery paragraph on spring roll stiffness and track width. '.repeat(3)};
  await assert.rejects(recoverOcr(db,[{...row,sha256:hash('different edition')}],'fixture'),/Invalid OCR edition/);
  assert.equal((await recoverOcr(db,[row],'fixture'))[0].quality,'needs-review');
  assert.equal((await recoverOcr(db,[row],'fixture'))[0].pages,1);
  assert.equal((await searchRecovery(db,'spring stiffness'))[0].pdf_page,1);
  assert.equal((await db.query("select extraction from onlyfast_engineering.page where edition_id='ocr'")).rows[0].extraction,'missing');
  assert.equal((await db.query('select count(*)::int n from onlyfast_engineering.review')).rows[0].n,0);
  await db.exec('set role engineering_reader');
  await assert.rejects(searchRecovery(db,'spring stiffness'),{code:'42501'});
  await db.exec('reset role; set role engineering_editor');
  assert.equal((await searchRecovery(db,'spring stiffness')).length,1);
  await db.exec('reset role');
});

const fixtureInput = (raceClass,feedback,opts = {}) => {
  const {discipline='dirt_oval',surface=discipline==='dirt_oval'?'dirt':'asphalt',facts={},manufacturer,model,
    domain='real',trackCondition,dirtLegends,observations,adjustments=[],events} = opts;
  return {request:{raceClass,discipline,feedback,observations,events},
    savedSetup:{raceClass},
    verifiedVehicle:{raceClass,discipline,surface,domain,manufacturer,model,facts,adjustments,trackCondition,dirtLegends}};
};
const oval = (raceClass,feedback,options={}) => fixtureInput(raceClass,feedback,options);
const hyper = (feedback,options={}) => oval('Lightning Sprints',feedback,{manufacturer:'hyper',model:'hyper-lightning',...options});
const micro = (feedback,options={}) => oval('micro_sprint',feedback,{manufacturer:'hyper',model:'hyper-x4-x7',...options});
const shaw = (feedback,options={}) => oval('Modified',feedback,{manufacturer:'larry-shaw',model:'shaw-modified',...options,facts:{rear:'four-link',...options.facts}});
const formula = (model,feedback,options={}) => fixtureInput('road_formula_winged',feedback,{discipline:'road_course',manufacturer:'dallara',model,...options});
const road = (feedback,options={}) => fixtureInput('road_gt3',feedback,{discipline:'road_course',...options});
const grouped = (...phases) => phases.map(([phase,symptom]) => ({phase,symptom,group:'one-corner'}));
const clarify = (...notes) => ({status:'clarification',notes});
const general = (extra = {}) => ({status:'general',mode:'GENERAL',citations:[],...extra});
const direct = (title,page,extra = {}) => ({status:'grounded',mode:'DIRECT',citations:[title+'#'+page],...extra});
const fallback = reason => ({status:'baseline',reason});

const attachedCases = [
  ['Dirt Legends',oval('Legends','Pushes going in'),clarify('verify-dirt-legends')],
  ['Dwarf Cars / three-link',oval('Dwarf Cars','Tight in and snaps loose off',{facts:{rear:'three-link'},adjustments:['lr-upper-link']}),general({hypothesis:'sequence'})],
  ['Modified / Harris four-link',oval('Modified','Tight entry, loose off',{manufacturer:'harris',model:'harris-2007-2015',facts:{rear:'four-link'}}),
    direct('Synthetic Harris',12,{hypothesis:'sequence'})],
  ['Modified / Shaw four-link',shaw('Should I raise LR lower to get more bite?',{observations:grouped(['exit','loose'])}),clarify('measure-grip')],
  ['Modified / Shaw four-link / high grip',shaw('Loose off, considering raising LR lower',{facts:{grip:'high'},observations:grouped(['exit','loose']),adjustments:['lr-lower-link']}),
    direct('Synthetic Shaw high',12)],
  ['Modified / Shaw four-link / low grip',shaw('Loose off, considering raising LR lower',{facts:{grip:'low'},observations:grouped(['exit','loose']),adjustments:['lr-lower-link']}),
    direct('Synthetic Shaw low',12)],
  ['Hyper Lightning Sprint / wingless / adjustable LF',hyper('Loose on throttle',{facts:{wing:'wingless',adjustableLF:'yes'},adjustments:['lf-rebound','top-wing']}),
    direct('Synthetic Hyper wingless',1)],
  ['Hyper Lightning Sprint / winged / large oval',hyper('Loose on entry',{facts:{wing:'winged',track:'large'},adjustments:['lf-rr-diagonal']}),
    direct('Synthetic Hyper large',1)],
  ['Hyper Lightning Sprint / winged / small oval',hyper('Loose center off',{facts:{wing:'winged',track:'small'},observations:grouped(['mid','loose']),adjustments:['rf-lr-diagonal']}),
    direct('Synthetic Hyper small',1)],
  ['X4-X7 wishbone micro / wing unknown',micro('LR bottoms on entry',{facts:{rear:'wishbone'}}),clarify('verify-wing')],
  ['X4-X7 wishbone micro / winged',micro('Confirmed LR bottoming on entry',{facts:{rear:'wishbone',wing:'winged',lrBottoming:true,lrCompressionAdjustable:true},adjustments:['lr-compression']}),
    direct('Synthetic X4–X7',9)],
  ['Road course / spool',road('Inside wheelspin on exit',{facts:{differential:'spool'}}),clarify('verify-differential-and-wheel-speed')],
  ['Road course / adjustable dampers',road('Pushes as I add throttle',{facts:{adjustableBump:'yes'}}),clarify('hold-conflicting-rear-damping-direction')],
  ['RC Oval / dirt / independent toe',fixtureInput('RC Oval','Loose off',{discipline:'rc',domain:'rc',surface:'dirt',facts:{independentToe:'yes'},adjustments:['rr-toe']}),
    direct('Synthetic Murphy',10)],
  ['Pavement Late Model',fixtureInput('Pavement Late Model','Loose center',{discipline:'pavement_oval',observations:grouped(['mid','loose'])}),
    direct('Synthetic pavement',2)],
  ['Formula / F317',formula('dallara-f317','How do I change front roll center?'),clarify('obtain-matching-roll-center-documentation')],
  ['Unknown class',oval('Unknown','Snaps'),clarify('clarify-phase-or-configuration')],
  ['No applicable approved evidence / verified class',oval('Late Model','Need a general explanation',{observations:grouped(['exit','loose'])}),general()],
  ['Grounded response / forged page',oval('Modified','Tight entry, loose off',{manufacturer:'harris',model:'harris-2007-2015',facts:{rear:'four-link'}}),fallback('invalid_recommendation')],
  ['Grounded response / withdrawn rule',hyper('Loose on throttle',{facts:{wing:'wingless',adjustableLF:'yes'},adjustments:['lf-rebound']}),fallback('evidence_changed')],
];

const originalCases = [
  ['loose entry and tight exit',oval('Late Model','Loose entry then tight exit'),general({hypothesis:'sequence'})],
  ['winged dry slick',oval('Winged Sprint Cars','Loose exit',{trackCondition:'dry-slick',facts:{wing:'winged'},adjustments:['top-wing']}),direct('Synthetic winged slick',2)],
  ['winged heavy',oval('Winged Sprint Cars','Loose exit',{trackCondition:'heavy',facts:{wing:'winged'},adjustments:['top-wing']}),general()],
  ['non-wing contradictory equipment',oval('Non-Wing Sprint Cars','Loose exit',{facts:{wing:'winged'},adjustments:['top-wing']}),clarify('clarify-phase-or-configuration')],
  ['dirt legends verified',oval('Legends','Pushes going in',{dirtLegends:true}),general()],
  ['rough-track travel unknown',micro('Bottoming on entry',{trackCondition:'rough',facts:{rear:'wishbone',wing:'winged'},adjustments:['lr-compression']}),general()],
  ['cushion event',oval('Late Model','Loose exit',{events:[{stage:'throttle-pickup',observation:'surface-change',group:'one-corner'}]}),general()],
  ['brake-induced instability',road('Unstable on entry',{events:[{stage:'braking',observation:'instability',group:'one-corner'}]}),general()],
  ['roll when middle is satisfactory',oval('Dwarf Cars','Excessive body roll',{observations:grouped(['entry','tight'],['mid','perfect'])}),general()],
  ['kart pressure context',fixtureInput('road_karts','Loose entry',{discipline:'road_course'}),direct('Synthetic kart',6)],
  ['wrong formula model',formula('dallara-f317','Tight entry',{observations:grouped(['entry','tight'])}),general()],
  ['matching formula model',formula('dallara-f308','Tight entry',{observations:grouped(['entry','tight'])}),direct('Synthetic F308',13)],
  ['unsupported adjustment amount',hyper('Loose on throttle',{facts:{wing:'wingless',adjustableLF:'yes'},adjustments:['lf-rebound']}),fallback('invalid_recommendation')],
  ['repository unavailable',oval('Dwarf Cars','Loose exit'),fallback('repository_unavailable')],
  ['real vs sim',fixtureInput('Pavement Late Model','Loose center',{discipline:'pavement_oval',domain:'simulation',facts:{game:'iracing'}}),
    direct('Synthetic iRacing',2)],
  ['inference cannot be represented as direct',oval('Modified','Loose exit',{manufacturer:'harris',model:'harris-2007-2015',
    facts:{rear:'four-link'},adjustments:['lr-upper-link']}),fallback('unwarranted-direct-attribution')],
];

test('diagnostic timelines retain structured stages and never infer a shared road corner from the form', () => {
  assert.equal(parseHandling('Not loose on entry, tight off').length,0);
  assert.deepEqual(parseHandling('pushes going in, then snaps loose when I pick up the throttle').map(o => [o.phase,o.symptom]),
    [['entry','tight'],['exit','loose']]);
  const input = oval('Late Model','',{events:[
    {stage:'straight',observation:'neutral',group:'A'}, {stage:'throttle-pickup',observation:'loose',group:'A'},
    {stage:'brake-release',observation:'tight',group:'A'},{stage:'mid',observation:'perfect',group:'A'},
  ]});
  const plan = diagnosis(input);
  assert.deepEqual(plan.timeline.map(item=>item.stage),['brake-release','mid','throttle-pickup','straight']);
  assert.deepEqual(plan.protectedPhases,['mid']);
  assert.equal(plan.hypotheses[0].first,'brake-release');
  const separate = road('');
  separate.savedSetup.road_low_speed_entry = 'tight';
  separate.savedSetup.road_low_speed_exit = 'loose';
  assert.deepEqual(diagnosis(separate).hypotheses,[]);
  const malformed = road('',{observations:[null,{phase:'entry',symptom:'understeer'}]});
  assert.ok(diagnosis(malformed).notes.includes('clarify-phase-or-configuration'));
  const synonyms = road('',{observations:grouped(['entry','understeer'],['exit','oversteer'])});
  assert.equal(diagnosis(synonyms).hypotheses[0].kind,'sequence');
});

test('priority preserves good phases, rejects incompatible adjustments and prefers a reversible same-corner check', () => {
  const rows = [
    {id:'disrupt',action:'increase',adjustment:'link',disrupts:['mid']},
    {id:'missing',action:'increase',adjustment:'wing'},
    {id:'wrong',action:'observe',incompatible:{rear:'three-link'}},
    {id:'later',topic:'travel',action:'observe'},
    {id:'earlier',topic:'sequence',action:'observe',reversible:true,complexity:1},
  ];
  const plan = rankApproved(rows,{facts:{earlierSymptom:'tight',rear:'three-link'},protected:['mid']},{adjustments:['link']});
  assert.deepEqual(plan.map(row=>row.id),['earlier','later']);
  assert.ok(plan[0].priorityReasons.includes('earlier same-corner symptom'));
});

test('Phase 2 off flag avoids every repository or generator callback', async () => {
  const result = await runPhase2Assist({request:{}},{existing:async () => baseline,
    retrieve:()=>assert.fail(),general:()=>assert.fail(),grounded:()=>assert.fail()});
  assert.deepEqual(result,{status:'baseline',reason:'disabled',response:baseline});
});

test('attached and original scenarios through isolated PostgreSQL and synthetic reasoning', async t => {
  const db = await sandbox();
  t.after(() => db.close());
  await initializeCatalog(db);
  await db.exec(readFileSync(new URL('../qa/engineering-repository/phase2/schema.sql',import.meta.url),'utf8'));
  await db.exec(`set search_path=onlyfast_engineering,public;
    insert into racing_class values ('pavement_oval','Pavement Late Model','simulation');
    insert into manufacturer values ('hyper','Synthetic Hyper'),('harris','Synthetic Harris'),('larry-shaw','Synthetic Shaw'),('dallara','Synthetic Formula');
    insert into chassis_model values ('hyper','hyper-lightning','Synthetic Lightning'),('hyper','hyper-x4-x7','Synthetic Wishbone'),
      ('harris','harris-2007-2015','Synthetic Modified'),('larry-shaw','shaw-modified','Synthetic Modified'),
      ('dallara','dallara-f308','Synthetic Formula'),('dallara','dallara-f317','Synthetic Formula');
    insert into reviewer values (session_user,'00000000-0000-0000-0000-000000000007');`);
  const make = (id,title,pdfPage,scope,more={}) => ({id,title,pdfPage,scope,...more});
  const scopes = (race_class,discipline,phase,symptom,other={}) => ({race_class,discipline,phase,symptom,...other});
  const chassis = (manufacturer_id,model_id,required_facts) => ({manufacturer_id,model_id,required_facts});
  const fixtures = [
    make('harris-sequence','Synthetic Harris',12,scopes('Modified','dirt_oval','exit','loose',
      chassis('harris','harris-2007-2015',{rear:'four-link',earlierPhase:'entry',earlierSymptom:'tight'})),{topic:'sequence'}),
    make('harris-inferred','Synthetic fitting',8,scopes('Modified','dirt_oval','exit','loose',
      chassis('harris','harris-2007-2015',{rear:'four-link'})),{adjustment:'lr-upper-link',action:'increase',inferred:true}),
    make('shaw-high','Synthetic Shaw high',12,scopes('Modified','dirt_oval','exit','loose',
      chassis('larry-shaw','shaw-modified',{rear:'four-link',grip:'high'})),{adjustment:'lr-lower-link',action:'increase'}),
    make('shaw-low','Synthetic Shaw low',12,scopes('Modified','dirt_oval','exit','loose',
      chassis('larry-shaw','shaw-modified',{rear:'four-link',grip:'low'}))),
    make('hyper-wingless','Synthetic Hyper wingless',1,scopes('Lightning Sprints','dirt_oval','exit','loose',
      chassis('hyper','hyper-lightning',{wing:'wingless',adjustableLF:'yes'})),{adjustment:'lf-rebound',action:'decrease'}),
    make('hyper-large','Synthetic Hyper large',1,scopes('Lightning Sprints','dirt_oval','entry','loose',
      chassis('hyper','hyper-lightning',{wing:'winged',track:'large'})),{adjustment:'lf-rr-diagonal',action:'increase'}),
    make('hyper-small','Synthetic Hyper small',1,scopes('Lightning Sprints','dirt_oval','mid','loose',
      chassis('hyper','hyper-lightning',{wing:'winged',track:'small'})),{adjustment:'rf-lr-diagonal',action:'increase'}),
    make('x-compress','Synthetic X4–X7',9,scopes('micro_sprint','dirt_oval','entry','bottoming',
      chassis('hyper','hyper-x4-x7',{rear:'wishbone',wing:'winged',lrBottoming:'yes',lrCompressionAdjustable:'yes'})),{adjustment:'lr-compression',action:'increase'}),
    make('rc-toe','Synthetic Murphy',10,scopes('RC Oval','rc','exit','loose',{surface:'dirt',required_facts:{independentToe:'yes'}}),
      {domain:'rc',adjustment:'rr-toe',action:'increase'}),
    make('pavement','Synthetic pavement',2,scopes('Pavement Late Model','pavement_oval','mid','loose')),
    make('iRacing','Synthetic iRacing',2,scopes('Pavement Late Model','pavement_oval','mid','loose',{required_facts:{game:'iracing'}}),{domain:'simulation'}),
    make('winged-slick','Synthetic winged slick',2,scopes('Winged Sprint Cars','dirt_oval','exit','loose',
      {track_condition:'dry-slick',required_facts:{wing:'winged'}}),{adjustment:'top-wing',action:'change'}),
    make('dwarf-four','Synthetic wrong linkage',4,scopes('Dwarf Cars','dirt_oval','exit','loose',
      {required_facts:{rear:'four-link'}}),{adjustment:'lr-upper-link',action:'increase'}),
    make('f308','Synthetic F308',13,scopes('road_formula_winged','road_course','entry','tight',chassis('dallara','dallara-f308',{}))),
    make('kart','Synthetic kart',6,scopes('road_karts','road_course','entry','loose')),
  ];
  const q = (sql,args=[]) => db.query(sql,args);
  for (const item of fixtures) {
    const {id,title,pdfPage,scope,domain='real',adjustment,action='observe',topic='sequence'} = item;
    await q('insert into work(id,title) values($1,$2)',[id,title]);
    await q('insert into edition(id,work_id,sha256,page_count,source_domain) values($1,$1,$2,$3,$4)',[id,hash(id),pdfPage,domain]);
    await addPages(db,[{edition_id:id,page_count:pdfPage,pdf_page:pdfPage,body:'Synthetic private engineering passage.',extraction:'text'}]);
    await db.transaction(tx => addDrafts(tx,[{principle_id:id,rev:1,topic_id:topic,
      classification:scope.model_id?'chassis_model':'class',domain,basis:'Compare the fixture mechanism in a controlled check.',
      mechanism:'Controlled check of the reported condition.',expected_effect:'A consistent comparison.',
      tradeoffs:'Preserve other handling phases.',evidence_quality:'controlled',confidence:4,adjustment,action,
      scope:[scope],evidence:[{edition_id:id,pdf_page:pdfPage,anchor_found:true}]}]));
    await q(`insert into phase2_detail values($1,1,5,$2,'diagnosis',null,'{}','{}','{}',1,true,'testing')`,
      [id,item.inferred?'INFERRED':'DIRECT']);
  }
  await db.exec('set role engineering_reviewer');
  for (const item of fixtures) await decideReview(db,{id:item.id,rev:1,decision:'approved',rationale:'Synthetic scenario',
    inspected:{[item.id+':'+item.pdfPage]:hash(item.id)}});
  await db.exec('reset role; set role engineering_reader');
  await assert.rejects(q('select * from onlyfast_engineering.phase2_detail'),{code:'42501'});
  await assert.rejects(q('select * from onlyfast_engineering.page'),{code:'42501'});
  const caseObjects = [...attachedCases,...originalCases].map(([id,input,expected])=>({id,input,expected}));
  const sourcePath = process.env.ONLYFAST_PHASE2_REVIEW_FILE;
  if (sourcePath) {
    const supplement = JSON.parse(readFileSync(sourcePath,'utf8'));
    assert.deepEqual(supplement.scenarios.map(item=>item.context),attachedCases.map(item=>item[0]));
  }
  const evaluate = async item => {
    const firstReader = phase2Reader(q,item.input.verifiedVehicle);
    return {
      readFlag:()=> 'true',existing:async()=>baseline,
      retrieve: item.id==='repository unavailable' ? async()=>{throw new Error('Unavailable');} : firstReader,
      general:async()=>({actions:[{zone:0,recommendation:'Compare the onset in another controlled run.',
        reasoning:'The current cause is not established.',expectedEffect:'Identify the onset.',caution:'Protect good zones.'}]}),
      grounded:async request=>{
        const row = JSON.parse(request.messages.at(-1).content).evidence[0];
        if (item.id.startsWith('Grounded response / withdrawn')) {
          await db.exec('reset role; set role engineering_reviewer');
          await decideReview(db,{id:'hyper-wingless',rev:1,decision:'withdrawn',rationale:'Synthetic withdrawal'});
          await db.exec('reset role; set role engineering_reader');
        }
        return {actions:[{zone:row.zone,classification:'DIRECT',evidenceIds:[row.id],action:row.action,
          adjustment:row.adjustment,recommendation:item.id==='unsupported adjustment amount'?'Change 2 clicks.':'Make a controlled comparison.',
          reasoning:'Check the observed mechanism.',expectedEffect:'A consistent comparison.',caution:'Preserve other handling phases.',
          ...(item.id.startsWith('Grounded response / forged')?{citations:[{title:'Forged',pdfPage:99}]}:{})}]};
      },
      verify:async request=>{
        const output = JSON.parse(request.messages.at(-1).content).item;
        return {supported:true,classification:output.classification,supportingIds:output.evidenceIds};
      },
    };
  };
  // Withdrawal must run last so it does not change another scenario's fixture.
  const ordered = caseObjects.toSorted((a,b)=>Number(a.id.includes('withdrawn'))-Number(b.id.includes('withdrawn')));
  for (const item of ordered) await t.test(item.id,async()=>{
    const {results:[result]}=await evaluateCases([item],evaluate);
    assert.deepEqual(result.failures,[]);
  });
  await db.exec('reset role; set role engineering_editor');
  const queue = await reviewQueue(db,{classId:'Modified',manufacturer:'harris',work:'harris-sequence',status:'approved'});
  assert.deepEqual(queue.map(item=>item.principle_id),['harris-sequence']);
  assert.equal((await reviewRecord(db,'harris-sequence')).source[0].pdf_page,12);
  assert.equal((await reviewRecord(db,'harris-sequence',{passages:true})).source[0].body,'Synthetic private engineering passage.');
  await db.exec('reset role');
  const rev = await reviseRecord(db,{principle_id:'harris-sequence',topic_id:'sequence',classification:'class',domain:'real',
    basis:'Revised scope survives individual technical review.',tradeoffs:'Retain configuration.',
    scope:[scopes('Modified','dirt_oval','entry','tight')],evidence:[{edition_id:'harris-sequence',pdf_page:12}]});
  assert.equal(rev,2);
  await db.exec('set role engineering_reviewer');
  await decideReview(db,{id:'harris-sequence',rev:2,decision:'rejected',rationale:'Synthetic rejection'});
  await db.exec('reset role');
  assert.deepEqual((await reviewRecord(db,'harris-sequence')).decisions.map(row=>row.decision),['rejected','approved']);
});
