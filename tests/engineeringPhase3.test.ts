import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { sandbox } from '../qa/engineering-repository/sandbox.mjs';
import { addDrafts, addPages, hash, initializeCatalog } from '../qa/engineering-repository/intake.mjs';
import { auditArchive, classDefinitions, derivedCalculations, generateScenarios, roadSample, zonesFor } from '../qa/engineering-repository/phase3/scenarios.mjs';
import { evaluationRunner, fixtureEvidence, livePlan } from '../qa/engineering-repository/phase3/evaluation.mjs';
import { runNegativeControls } from '../qa/engineering-repository/phase3/negative.mjs';
import { approvedRetriever } from '../qa/engineering-repository/phase3/retrieval.mjs';
import { rubric, scopeMatches, scoreReview, validateAnswer } from '../qa/engineering-repository/phase3/validate.mjs';
import { addSourceShortlist, initializeStore, markReady, storeBatch, unblindCompleted } from '../qa/engineering-repository/phase3/store.mjs';
import { reviewServer } from '../qa/engineering-repository/phase3/server.mjs';

const inputArchive=process.env.ONLYFAST_PHASE3_ARCHIVE;
const fallbackRows=classDefinitions.filter(item=>item.discipline==='dirt_oval').flatMap(({raceClass})=>
  ['T','L','P'].flatMap(a=>['T','L','P'].flatMap(b=>['T','L','P'].map(c=>({id:raceClass+'/'+a+b+c,inputs:{currentSetup:{}}})))));
const audit=inputArchive?auditArchive(inputArchive):{rows:fallbackRows};
const scenarios=generateScenarios(audit);
const dwarf=scenarios.find(row=>row.id==='Dwarf Cars/TPL');
const road=scenarios.find(row=>row.discipline==='road_course'&&row.raceClass==='GT3'&&row.variant==='dry'&&row.targets.length===1);
const rc=scenarios.find(row=>row.discipline==='rc'&&row.raceClass==='RC Oval'&&row.variant==='setup');
const moto=scenarios.find(row=>row.discipline==='motorcycle'&&row.raceClass==='Road Racing / Superbike'&&row.variant==='setup');
const modified=scenarios.find(row=>row.raceClass==='Modified'&&row.variant==='tacky'&&row.feedback.entry==='tight'&&row.feedback.mid==='perfect'&&row.feedback.exit==='loose');
const evaluate=evaluationRunner({exerciseFixtures:true});

test('current schema inventory expands archive inputs across all 64 discipline and class pairs',()=>{
  assert.equal(new Set(classDefinitions.map(item=>item.raceClass)).size,63);
  assert.equal(classDefinitions.length,64);
  assert.equal(scenarios.length,10068);
  assert.equal(new Set(scenarios.map(row=>row.id)).size,scenarios.length);
  const byDiscipline=Map.groupBy(scenarios,row=>row.discipline);
  for(const [discipline,rows] of byDiscipline){
    const count=discipline==='dirt_oval'?27:discipline==='road_course'?33:64;
    for(const [raceClass,items] of Map.groupBy(rows,row=>row.raceClass)){
      assert.equal(new Set(items.map(row=>JSON.stringify(row.feedback))).size,count);
      assert.ok(items.every(row=>Object.keys(row.feedback).length===zonesFor(discipline).length));
      if(discipline==='dirt_oval')assert.equal(items.filter(row=>row.variant==='baseline').length,27,raceClass);
    }
  }
  assert.equal(scenarios.filter(row=>row.discipline==='dirt_oval'&&row.variant==='baseline').length,432);
  if(inputArchive)assert.equal(audit.summary.classFieldDrift.length,0);
});

test('all road level pairs are covered without forcing one handling zone or gearing into another',()=>{
  const sample=roadSample();
  const zones=zonesFor('road_course');
  for(const [i,a] of zones.entries())for(const [j,b] of zones.entries())if(i<j){
    for(const av of a.options)for(const bv of b.options)assert.ok(sample.some(row=>row[i]===av&&row[j]===bv));
  }
  assert.ok(!Object.hasOwn(road.request,'entry_handling'));
  assert.equal(road.request.currentSetup.road_straightaway,road.feedback.road_straightaway);
  assert.ok(!zones.at(-1).options.includes('tight'));
});

test('real fields do not imply installed parts and discipline filters constrain real, RC and bike evidence',()=>{
  assert.equal(dwarf.vehicle.adjustments.lr_upper_four_link_setting,undefined);
  for(const name of ['Winged Sprint Cars','Non-Wing Sprint Cars','Lightning Sprints','micro_sprint']){
    const row=scenarios.find(row=>row.raceClass===name&&row.variant==='tacky');
    if(row.vehicle.facts.wing==='wingless')assert.ok(!Object.values(row.vehicle.adjustments).some(item=>item.id==='top-wing'));
  }
  assert.ok(moto.vehicle.adjustments.fork_preload);
  assert.ok(rc.vehicle.adjustments.rear_toe);
  assert.equal(scopeMatches({domain:'real',discipline:'dirt_oval'},rc),false);
  assert.equal(scopeMatches({domain:'simulation',discipline:'road_course'},road),false);
  assert.equal(scopeMatches({domain:'real',level:1,kind:'physics',layouts:['four-wheel']},moto),false);
  assert.equal(scopeMatches({domain:'real',level:1,kind:'physics',layouts:['two-wheel','four-wheel']},moto),true);
  assert.equal(scopeMatches({domain:'real',discipline:'dirt_oval',manufacturer:'dallara'},modified),false);
});

test('identical inputs run through the real Setup Assist handler with three injected responses',async()=>{
  const seen=[];
  const bridge=evaluationRunner({provider:payload=>{
    const {scenario,arm,currentRequest,calculated}=payload;
    seen.push({arm,hash:scenario.inputHash,currentRequest,calculated});
    return {answer:{status:'ok',raceClass:scenario.raceClass,discipline:scenario.discipline,feedback:scenario.feedback,
      protect:scenario.protected,decision:'diagnose',text:'Compare the same zone on another lap.',actions:[],calculations:[]},
    usage:{inputTokens:900,outputTokens:66}};
  }});
  const result=await bridge(modified);
  assert.equal(new Set(result.map(row=>row.inputHash)).size,1);
  assert.ok(result.every(row=>row.check.pass&&row.metrics.tokenOrigin==='provided-usage'&&row.metrics.billedCost===null));
  assert.deepEqual(seen[0].currentRequest.messages,seen[1].currentRequest.messages.slice(0,-1));
  assert.deepEqual(seen[0].currentRequest.messages,seen[2].currentRequest.messages.slice(0,-1));
  assert.match(seen[0].currentRequest.messages[1].content,/measured_facts: laps=3/);
  assert.equal(seen[0].calculated.length,0);
  assert.equal(seen[1].calculated.length,0);
  assert.equal(seen[2].calculated.length,derivedCalculations(modified).length);
  for(const item of result)assert.match(item.formatted,/## Summary/);
});

test('three practical perfect controls remain maintain, with independent all-discipline cost plan',async()=>{
  for(const name of ['Dwarf Cars','GT3','RC Oval']){
    const input=scenarios.find(row=>row.raceClass===name&&row.protected.length===row.zones.length);
    const results=await evaluate(input);
    assert.ok(results.every(item=>item.modelAnswer.decision==='maintain'&&item.modelAnswer.actions.length===0&&item.check.pass));
  }
  const proposed=livePlan(scenarios);
  assert.equal(proposed.scenarios,26);
  assert.equal(proposed.calls,78);
  assert.equal(new Set(proposed.selected.map(row=>row.discipline)).size,5);
  assert.ok(Math.abs(proposed.projectedTotal-0.67275)<0.000001);
});

test('23 hostile structured responses are rejected, while rubric normalizes legitimate N/A and fails critical responses',()=>{
  const controls=runNegativeControls(scenarios);
  assert.equal(controls.rejected.length,23);
  assert.equal(controls.responses.filter(response=>response.check.critical).length,2);
  assert.ok(controls.rejected.some(control=>control.expected==='incorrect-calculation'&&control.critical));
  const score=Object.fromEntries(rubric.filter(item=>item.id!=='citation').map(item=>[item.id,3]));
  const general={applicable:{citation:false},critical:false};
  assert.deepEqual(scoreReview(score,general),{score:75,failed:false,applicableWeight:90});
  assert.deepEqual(scoreReview(score,{...general,critical:true}),{score:null,failed:true,applicableWeight:90});
  assert.throws(()=>scoreReview({...score,citation:0},general),/Inapplicable/);
});

test('actual approved ledger retrieval suppresses drafts, scope mismatches and withdrawn revisions',async t=>{
  const db=await sandbox();t.after(()=>db.close());
  await initializeCatalog(db);
  await db.exec(readFileSync(new URL('../qa/engineering-repository/phase2/schema.sql',import.meta.url),'utf8'));
  await db.exec("set search_path=onlyfast_engineering,public; insert into manufacturer values ('harris','Fixture Harris'); insert into chassis_model values ('harris','harris-2007-2015','Fixture chassis'); insert into work(id,title) values('work','Test publication'); insert into reviewer values(session_user,'00000000-0000-0000-0000-000000000012')");
  const digest=hash('Phase 3 test publication');
  await db.query("insert into edition(id,work_id,sha256,page_count,source_domain) values('fixture','work',$1,1,'real')",[digest]);
  await addPages(db,[{edition_id:'fixture',page_count:1,pdf_page:1,body:'Synthetic scope test.',extraction:'text'}]);
  await db.transaction(tx=>addDrafts(tx,[{principle_id:'fixture-example',rev:1,topic_id:'lr-upper',classification:'chassis_model',
    domain:'real',basis:'Exercise a controlled comparison.',mechanism:'Test-only comparison.',expected_effect:'Observe the difference.',
    tradeoffs:'Preserve good phases.',evidence_quality:'measured',confidence:4,action:'change',adjustment:'lr-upper-link',
    scope:[{race_class:'Modified',discipline:'dirt_oval',manufacturer_id:'harris',model_id:'harris-2007-2015',
      phase:'exit',symptom:'loose',required_facts:{rear:'four-link'}}],evidence:[{edition_id:'fixture',pdf_page:1}]}]));
  assert.deepEqual(await (await approvedRetriever(db))(modified),{});
  await db.exec('set role engineering_reviewer');
  await db.query("select record_review('fixture-example',1,'approved','Synthetic only',$1)",[{'fixture:1':digest}]);
  await db.exec('reset role');
  const read=await approvedRetriever(db);
  const matched=await read(modified);
  assert.equal(Object.values(matched)[0].title,'Test publication');
  assert.deepEqual(await read(dwarf),{});
  const raw={status:'ok',raceClass:'Modified',discipline:'dirt_oval',feedback:modified.feedback,protect:modified.protected,decision:'adjust',
    actions:[{field:'lr_upper_four_link_setting',target:'exit',direction:'change',mode:'DIRECT',evidenceIds:Object.keys(matched),
      effects:['exit'],acknowledged:['mid'],tradeoff:'Protect middle.',text:'Compare the fitted pickup.'}]};
  assert.equal(validateAnswer(modified,raw,{evidence:matched}).pass,true);
  await db.exec('set role engineering_reviewer');
  await db.query("select record_review('fixture-example',1,'withdrawn','Synthetic only','{}')");
  await db.exec('reset role');
  assert.deepEqual(await (await approvedRetriever(db))(modified),{});
});

test('loopback review API authenticates independent profiles, hides arms, persists corrections and gates source bytes',async t=>{
  const db=await sandbox();
  const directory=mkdtempSync(join(tmpdir(),'onlyfast-review-test-'));
  const pdfPath=join(directory,'synthetic.pdf');
  const pdf=Buffer.from('%PDF-1.4 synthetic fixture');
  writeFileSync(pdfPath,pdf);
  const server=reviewServer(db,{library:directory});
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();unlinkSync(pdfPath);rmdirSync(directory);});
  const credentials=await initializeStore(db);
  const nominal=await evaluate(dwarf);
  const other=await evaluate(road);
  await storeBatch(db,[{scenario:dwarf,ordinal:1,answers:nominal},{scenario:road,ordinal:2,answers:other}]);
  await db.exec("insert into onlyfast_engineering.work(id,title) values('test-work','Synthetic source')");
  const digest=hash(pdf);
  await db.query("insert into onlyfast_engineering.edition (id,work_id,sha256,page_count,source_domain) values('test-edition','test-work',$1,1,'real')",[digest]);
  await db.exec("insert into onlyfast_engineering.page (edition_id,page_count,pdf_page,extraction,body) values('test-edition',1,1,'text','fixture')");
  await addSourceShortlist(db,[{edition_id:'test-edition',pdf_page:1,title:'Synthetic source',author:'Synthetic author',
    sha256:digest,filename:'synthetic.pdf',printed_page:'7',discipline:'dirt_oval',raceClass:'Dwarf Cars'}]);
  await markReady(db,{tests:true});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const api=(route,{cookie,body,badOrigin=false}={})=>fetch(origin+'/api/'+route,{
    headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json',Origin:badOrigin?'https://fixture.invalid':origin}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
  });
  assert.equal((await api('catalog')).status,401);
  assert.equal((await api('login',{body:{username:'CJ',password:'wrong'}})).status,401);
  const sessions={};
  for(const name of ['cj','alan']){
    const response=await api('login',{body:{username:name,password:credentials[name]}});
    assert.equal(response.status,200);
    const header=response.headers.get('set-cookie');
    assert.match(header,/HttpOnly.*SameSite=Strict/);
    sessions[name]=header.split(';')[0];
  }
  const caseFor=async name=>{
    const value=await api('case?id='+encodeURIComponent(dwarf.id),{cookie:sessions[name]});
    assert.equal(value.status,200);
    return value.json();
  };
  const cj=await caseFor('cj'), alan=await caseFor('alan');
  assert.deepEqual(cj.history,[]);
  assert.deepEqual(alan.history,[]);
  assert.equal(cj.answers.length,3);
  assert.ok(cj.answers.every(answer=>!['arm','response_id','metrics','formatted'].some(field=>Object.hasOwn(answer,field))));
  assert.deepEqual((await caseFor('cj')).answers,cj.answers);
  const sources=cj.sources;
  assert.equal(sources[0].printed_page,'7');
  const url='source?id='+sources[0].id;
  assert.equal((await api(url)).status,401);
  assert.deepEqual(Buffer.from(await (await api(url,{cookie:sessions.cj})).arrayBuffer()),pdf);
  const payload=answer=>({
    scenarioId:dwarf.id,slot:answer.slot,verdict:'correct',version:null,
    scores:Object.fromEntries(rubric.filter(item=>answer.validation.applicable[item.id]!==false).map(item=>[item.id,3])),
  });
  assert.equal((await api('reviews',{cookie:sessions.cj,body:payload(cj.answers[0]),badOrigin:true})).status,403);
  for(const answer of cj.answers){
    const body={...payload(answer),reviewerId:'alan',...(answer.slot===1?{
      correction:{guidance:'Verify the three-link hardware.',reasoning:'The adjustment must match installed links.',sourceIds:[sources[0].id]},
    }:{})};
    assert.equal((await api('reviews',{cookie:sessions.cj,body})).status,201);
  }
  assert.equal((await api('reviews',{cookie:sessions.cj,body:payload(cj.answers[0])})).status,400);
  assert.equal((await caseFor('alan')).history.length,0);
  assert.equal((await unblindCompleted(db)).length,0);
  for(const answer of alan.answers){
    assert.equal((await api('reviews',{cookie:sessions.alan,body:{...payload(answer),verdict:'needs-edits'}})).status,201);
  }
  const disagreement=await (await api('cases?discipline=dirt_oval&class=Dwarf%20Cars&filter=disagreement',{cookie:sessions.cj})).json();
  assert.equal(disagreement.length,1);
  assert.equal(disagreement[0].disagreement,true);
  assert.deepEqual(disagreement[0].handling,dwarf.zones.map(zone=>dwarf.feedback[zone.key]));
  const catalog=await (await api('catalog',{cookie:sessions.cj})).json();
  assert.equal(catalog.find(item=>item.race_class===road.raceClass).race_class_label,road.label);
  assert.equal((await unblindCompleted(db)).length,6);
  const own=await (await api('export',{cookie:sessions.cj})).json();
  assert.equal(own.reviews.length,3);
  assert.ok(own.reviews.every(item=>!Object.hasOwn(item,'arm')));
  assert.equal(own.reviews.find(item=>item.state)?.state,'pending-technical-review');
  assert.equal((await db.query('select count(*)::int n from onlyfast_engineering.review')).rows[0].n,0);
});
