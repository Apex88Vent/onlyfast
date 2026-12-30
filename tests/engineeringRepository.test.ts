import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildContext, postgresReader, runEngineeringAssist } from '../qa/engineering-repository/assist.mjs';
import { addDrafts, addPages, hash, ingestPdf, initializeCatalog, schema } from '../qa/engineering-repository/intake.mjs';
import { sandbox } from '../qa/engineering-repository/sandbox.mjs';

const legacyReply = { suggestion: 'Existing formatted Setup Assist response' };
const normalInput = {
  request: { raceClass: 'Modified', discipline: 'dirt_oval', exit_handling: 'loose' },
  savedSetup: { raceClass: 'Modified', lr_spring: 0 },
  verifiedVehicle: {
    raceClass: 'Modified', discipline: 'dirt_oval', manufacturer: 'fixture', model: 'fixture-a',
    surface: 'dirt', trackCondition: 'dry-slick', facts: { rear: 'four-link' },
    adjustments: ['lr-upper-link'], sessionId: 'synthetic-session',
  },
};
const direct = {
  classification: 'DIRECT', zone: 0, evidenceIds: ['0:fixture-a@1'],
  action: 'increase', adjustment: 'lr-upper-link',
  recommendation: 'Raise the left rear upper link angle.',
  reasoning: 'The revised link geometry can support drive under power.',
  expectedEffect: 'More exit traction.',
  caution: 'Keep the entry balance under observation.',
};
const source = {
  title: 'Synthetic Chassis Handbook', authors: ['Synthetic Author'], publisher: 'Synthetic Publisher',
  edition: 'Workshop edition', year: 2024, pdfPage: 3,
};
const rows = [{
  id: 'fixture-a', rev: 1, topic: 'lr-upper', classification: 'chassis_model',
  basis: 'Raise the left rear upper link angle.', mechanism: 'Geometry may affect drive under power.',
  expected_effect: 'More exit traction.', tradeoffs: 'Keep the entry balance under observation.',
  action: 'increase', adjustment: 'lr-upper-link', disrupts: [], citations: [source],
}];
const countForbidden = () => { throw new Error('unexpected call'); };
const mock = (overrides = {}) => ({
  readFlag: () => 'true', existing: async () => legacyReply, retrieve: async () => rows,
  grounded: async () => ({ actions: [direct] }), general: countForbidden,
  verify: async () => ({ supported: true, classification: 'DIRECT', supportingIds: direct.evidenceIds }),
  ...overrides,
});

test('repository disabled by default without repository reads, context preparation, or model calls', async () => {
  let calls = 0;
  for (const flag of [undefined, 'false', 'TRUE', true]) {
    const result = await runEngineeringAssist({ request: {} }, mock({
      readFlag: () => flag, existing: async () => { calls++; return legacyReply; },
      retrieve: countForbidden, grounded: countForbidden, general: countForbidden,
    }));
    assert.deepEqual(result, { status: 'baseline', reason: 'disabled', response: legacyReply });
  }
  assert.equal(calls, 4);
});

test('actual saved setup is used and body hardware or an unauthorized session grants no capability', () => {
  const context = buildContext({
    ...normalInput, request: { ...normalInput.request, currentSetup: { top_wing: 99 } },
    authorizedSession: { sessionId: 'wrong', telemetry: [{ measured: true, metric: 'speed', unit: 'mph', value: 80, phase: 'exit' }] },
    verifiedVehicle: { ...normalInput.verifiedVehicle,
      facts: { wing: 'wingless', front: 'torsion', rear: 'three-link' },
      adjustments: ['top-wing','front-coil-spring','lr-upper-link','lf-rebound'] },
  });
  assert.deepEqual(context.adjustments, ['lf-rebound']);
  assert.deepEqual(context.telemetry, []);
  assert.doesNotMatch(context.setup, /top_wing/);
  assert.equal(buildContext({ ...normalInput, savedSetup: { raceClass: 'Modified' },
    request: { ...normalInput.request, raceClass: 'RC Oval' } }), null);
});

test('separate corner groups, prior symptoms, protected phases, telemetry and authorized history reach retrieval', async () => {
  const queries = [];
  const input = { ...normalInput, request: { ...normalInput.request, observations: [
    { phase: 'entry', symptom: 'tight', group: 'corner-a', braking: 'yes' },
    { phase: 'mid', symptom: 'perfect', group: 'corner-a' },
    { phase: 'exit', symptom: 'loose', group: 'corner-a', onPower: 'yes' },
    { phase: 'exit', symptom: 'loose', group: 'corner-b' },
  ] }, authorizedSession: { sessionId: 'synthetic-session',
    telemetry: [{ measured: true, metric: 'brake-pressure', group: 'corner-a', phase: 'entry', unit: 'psi', value: 12 },
      { measured: false, metric: 'lateral-g', group: 'corner-b', phase: 'exit', unit: 'g', value: 99 }],
    history: [{ adjustment: 'lr-upper-link', change: 'increased', result: 'exit improved' },
      { adjustment: 'top-wing', change: 'increased', result: 'unverified' }] } };
  await runEngineeringAssist(input, mock({
    retrieve: async query => { queries.push(query); return []; },
    general: async () => ({ actions: [{ zone: 0, recommendation: 'Compare entry traces.', reasoning: 'The issue starts under braking.',
      expectedEffect: 'Identify the point of onset.', caution: 'Retain the existing mid-corner balance.' }] }),
  }));
  assert.equal(queries.length, 3);
  assert.equal(queries[1].observation.facts.earlierSymptom, 'tight');
  assert.equal(queries[1].observation.facts.onPower, 'yes');
  assert.equal(queries[0].observation.facts.pressureChannel, 'yes');
  assert.equal(queries[2].observation.facts.earlierPhase, undefined);
  assert.deepEqual(queries[1].observation.protected, ['mid']);
  assert.equal(queries[2].context.telemetry.length, 1);
  assert.equal(queries[2].context.history.length, 1);
});

test('missing or ambiguous setup context falls through before retrieval', async () => {
  for (const request of [
    { raceClass: 'Modified', feedback: 'tight entry and loose exit' },
    { raceClass: 'Modified', feedback: 'not loose on entry' },
    { raceClass: 'Modified', observations: [{ phase: 'entry', symptom: 'tight' }, { phase: 'entry', symptom: 'loose' }] },
  ]) assert.equal((await runEngineeringAssist({ ...normalInput, request }, mock({ retrieve: countForbidden }))).reason, 'incomplete_context');
});

test('legacy road speed zones remain separate even at the same nominal corner speed', async () => {
  const facts = [];
  await runEngineeringAssist({
    request:{raceClass:'GT3',discipline:'road_course'},
    savedSetup:{raceClass:'GT3',road_low_speed_entry:'understeer',road_low_speed_exit:'oversteer'},
    verifiedVehicle:{raceClass:'GT3',discipline:'road_course',surface:'asphalt'},
  },mock({ retrieve:async ({observation}) => { facts.push(observation.facts); return []; } }));
  assert.deepEqual(facts,[{},{}]);
});

test('DIRECT attaches trusted page metadata per recommendation and keeps the five-heading legacy format', async () => {
  let reads = 0;
  const result = await runEngineeringAssist(normalInput, mock({
    retrieve: async () => { reads++; return rows; },
    grounded: async request => {
      assert.equal(request.response_format.json_schema.strict, true);
      assert.doesNotMatch(request.messages[1].content, /Synthetic Chassis Handbook|pdfPage|Synthetic Author/);
      return JSON.stringify({ actions: [direct] });
    },
  }));
  assert.equal(result.status, 'grounded');
  assert.equal(reads, 2);
  assert.deepEqual(result.actions[0].citations, [source]);
  assert.match(result.suggestion, /Recommended Changes\n- .*Synthetic Chassis Handbook, Workshop edition, PDF p\. 3/);
  assert.equal(result.suggestion.match(/^## /gm).length, 5);
});

test('INFERRED requires support from each applicable source and deduplicates identical page metadata', async () => {
  const second = { ...source, title: 'Another synthetic work', pdfPage: 9 };
  const inferred = { ...direct, classification: 'INFERRED', evidenceIds: ['0:fixture-a@1', '0:fixture-b@1'] };
  const result = await runEngineeringAssist(normalInput, mock({
    retrieve: async () => [...rows, { ...rows[0], id: 'fixture-b', citations: [source,second] }],
    grounded: async () => ({ actions: [inferred] }),
    verify: async () => ({ supported: true, classification: 'INFERRED', supportingIds: inferred.evidenceIds }),
  }));
  assert.deepEqual(result.actions[0].citations, [source,second]);
});

test('rejects foreign, duplicate, cross-zone and unsupported claims without relabeling them GENERAL', async () => {
  const invalid = [
    { evidenceIds: ['bogus'] }, { evidenceIds: [] }, { evidenceIds: [direct.evidenceIds[0], direct.evidenceIds[0]] },
    { zone: 1 }, { action: 'decrease' }, { classification: 'GENERAL' },
    { recommendation: 'Change 2 clicks.' }, { recommendation: 'Use PDF page 9.' }, { citations: [source] },
  ];
  for (const patch of invalid) {
    const result = await runEngineeringAssist(normalInput, mock({
      grounded: async () => ({ actions: [{ ...direct,...patch }] }), verify: countForbidden,
    }));
    assert.equal(result.reason,'invalid_recommendation');
  }
  for (const support of [{ supported: false }, { supported: true, classification: 'DIRECT', supportingIds: ['foreign'] }]) {
    const result = await runEngineeringAssist(normalInput,mock({ verify: async () => support }));
    assert.equal(result.reason,'invalid_recommendation');
  }
  assert.equal((await runEngineeringAssist(normalInput, mock({ grounded: async () => 'invalid json' }))).status, 'baseline');
});

test('no evidence invokes a separate uncited GENERAL call, with no repository text in the prompt', async () => {
  const result = await runEngineeringAssist(normalInput,mock({
    retrieve: async () => [], grounded: countForbidden,
    general: async request => {
      assert.doesNotMatch(request.messages[1].content,/Synthetic|fixture-a@1|evidenceIds/);
      return { actions: [{ zone:0, recommendation:'Repeat the same line.', reasoning:'Reduce variation between runs.',
        expectedEffect:'Comparable handling feedback.', caution:'Keep the setup unchanged for the comparison.' }] };
    },
  }));
  assert.equal(result.actions[0].classification,'GENERAL');
  assert.deepEqual(result.actions[0].citations,[]);
});

test('database downtime, deadlines and evidence withdrawal during generation preserve the baseline response', async () => {
  for (const retrieve of [async () => { throw Error('offline'); }, async ({ signal }) =>
    new Promise(resolve => signal.addEventListener('abort', () => resolve([])))]) {
    const response = await runEngineeringAssist(normalInput,mock({ retrieve, lookupMs: 5 }));
    assert.equal(response.reason,'repository_unavailable');
    assert.equal(response.response,legacyReply);
  }
  let calls = 0;
  const changed = await runEngineeringAssist(normalInput,mock({ retrieve: async () => calls++ ? [] : rows }));
  assert.equal(changed.reason,'evidence_changed');
});

test('isolated PostgreSQL permissions, ingestion, applicability, approvals and conflicts', async t => {
  const db = await sandbox();
  t.after(() => db.close());
  const q = (sql, args = []) => db.query(sql,args);
  const firstHash = hash('first synthetic document');
  const secondHash = hash('second synthetic document');
  const rcHash = hash('simulated scale model document');
  const simHash = hash('simulator setup document');
  await initializeCatalog(db);
  await db.exec(`set search_path = ${schema},public;
    create role reviewer_test login in role engineering_reviewer;
    create role unregistered_test login in role engineering_reviewer;
    create role reader_test login in role engineering_reader;
    insert into racing_class values ('road_course','sim-f3','simulation');
    insert into manufacturer values ('fixture','Synthetic Manufacturer'), ('other','Other Manufacturer');
    insert into chassis_model values ('fixture','fixture-a','Fixture A'),('fixture','fixture-b','Fixture B');
    insert into work values ('work-a','Synthetic Reference', 'Synthetic Publisher',2024),
      ('work-b','Second Synthetic Reference',null,null),('rc','RC Synthetic',null,null),('sim','Simulation Synthetic',null,null);
    insert into contributor values ('synthetic-author','Synthetic Author');
    insert into work_contributor values ('work-a','synthetic-author',1);`);
  for (const [id, work, digest, domain] of [['first','work-a',firstHash,'real'],['second','work-b',secondHash,'real'],
    ['rc','rc',rcHash,'rc'],['sim','sim',simHash,'simulation']]) {
    await q('insert into edition (id,work_id,sha256,page_count,source_domain) values ($1,$2,$3,3,$4)', [id,work,digest,domain]);
    await addPages(db,[{ edition_id:id, page_count:3, pdf_page:3, body:'Private text about load transfer.',extraction:'text' }]);
  }
  const base = {
    rev: 1, domain: 'real', topic_id: 'lr-upper', classification: 'chassis_model',
    basis: direct.recommendation, mechanism: direct.reasoning, expected_effect: direct.expectedEffect,
    tradeoffs: direct.caution, evidence_quality: 'technical_reference', confidence: 4,
    action: 'increase', adjustment: 'lr-upper-link',
    scope: [{ race_class:'Modified', discipline:'dirt_oval', manufacturer_id:'fixture', model_id:'fixture-a',
      phase:'exit',symptom:'loose',surface:'dirt',track_condition:'dry-slick',required_facts:{rear:'four-link'} }],
    evidence: [{ edition_id:'first',pdf_page:3,anchor_found:true }],
  };
  const scope = (discipline, race_class, required_facts = {}) => [{ discipline,race_class,phase:'exit',symptom:'loose',required_facts }];
  const documents = [
    { ...base, principle_id:'a' },
    { ...base, principle_id:'a', rev:2, basis:'Next editorial revision' },
    { ...base, principle_id:'b', action:'decrease', evidence:[{ edition_id:'second',pdf_page:3 }] },
    { ...base, principle_id:'wing', classification:'component', adjustment:'top-wing', topic_id:'wing',
      scope:scope('dirt_oval','Lightning Sprints',{wing:'winged'}) },
    { ...base, principle_id:'coil', classification:'component', adjustment:'front-coil-spring', topic_id:'springs',
      scope:scope('dirt_oval','Lightning Sprints',{front:'coil'}) },
    { ...base, principle_id:'dwarf', classification:'component',scope:scope('dirt_oval','Dwarf Cars',{rear:'four-link'}) },
    { ...base, principle_id:'universal', classification:'universal', action:'observe', adjustment:null,
      scope:[{phase:'exit',symptom:'loose'}] },
    { ...base, principle_id:'road', classification:'chassis_model', action:'observe', adjustment:null,
      scope:[{discipline:'road_course',race_class:'road_formula_winged',manufacturer_id:'fixture',model_id:'fixture-b',symptom:'loose'}] },
    { ...base, principle_id:'sequence', topic_id:'sequence', classification:'class', action:'observe', adjustment:null,
      scope:scope('dirt_oval','Modified',{earlierPhase:'entry',earlierSymptom:'tight'}) },
    { ...base, principle_id:'disrupts', disrupts:['mid'] },
    { ...base, principle_id:'keyword', classification:'universal', topic_id:'motion-ratio', basis:'Check installation motion ratio',
      action:'observe', adjustment:null, scope:[{}] },
    { ...base, principle_id:'rc', domain:'rc', classification:'class', action:'observe', adjustment:null,
      scope:scope('rc','RC Oval'), evidence:[{edition_id:'rc',pdf_page:3}] },
    { ...base, principle_id:'sim', domain:'simulation', classification:'simulation', action:'observe', adjustment:null,
      scope:scope('road_course','sim-f3'), evidence:[{edition_id:'sim',pdf_page:3}] },
  ];
  await db.transaction(tx => addDrafts(tx,documents));
  await db.transaction(tx => addDrafts(tx,documents));
  await assert.rejects(db.transaction(tx => addDrafts(tx,[{ ...documents[0], basis:'Changed contents' }])),/new revision/);
  const reader = postgresReader(q);
  async function asUser(role, run) {
    await db.exec('SET ROLE ' + role);
    try { return await run(); } finally { await db.exec('RESET ROLE'); }
  }
  const query = (context = {}, observation = {}) => asUser('reader_test', () => reader({
    context:{ ...buildContext(normalInput),...context },
    observation:{ phase:'exit',symptom:'loose',facts:{rear:'four-link'},protected:[],search:'',...observation },
  }));
  const status = (id,rev,decision,digest=firstHash,edition='first') => q(
    `select ${schema}.record_review($1,$2,$3,'Synthetic technical review',$4)`,
    [id,rev,decision,{ [edition+':3']:digest }],
  );
  const approve = (id,rev=1,digest=firstHash,edition='first') =>
    asUser('reviewer_test',() => status(id,rev,'approved',digest,edition));
  const ids = results => results.map(item => item.id);
  await t.test('drafts never retrieve; wrong hash and unknown reviewer cannot approve', async () => {
    assert.deepEqual(await query(),[]);
    await assert.rejects(asUser('unregistered_test',() => status('a',1,'approved')),/Authenticated technical reviewer/);
    // PGlite exposes one authenticated connection. Enroll that login for the
    // positive review tests, then execute with the reviewer role's grants.
    await q("insert into reviewer values (session_user,'00000000-0000-0000-0000-000000000123')");
    await assert.rejects(approve('a',1,secondHash),/inspected PDF hashes/);
    const tables = await q(`select count(*)::int as n from pg_tables where schemaname='${schema}' and not rowsecurity`);
    assert.equal(tables.rows[0].n,0);
    for (const role of ['anon','authenticated','service_role','reader_test']) {
      await assert.rejects(asUser(role,() => q(`select body from ${schema}.page`)),{ code:'42501' });
      await assert.rejects(asUser(role,() => status('a',1,'approved')),{ code:'42501' });
    }
    await assert.rejects(asUser('authenticated',() => reader({
      context:buildContext(normalInput), observation:{phase:'exit',symptom:'loose',facts:{},protected:[],search:''},
    })),{ code:'42501' });
  });
  await t.test('approval locks scope and provenance; latest draft leaves approved revision active', async () => {
    await approve('a');
    const hit = (await query())[0];
    assert.equal(hit.rev,1);
    assert.deepEqual(hit.citations,[{ ...source, title:'Synthetic Reference', edition:null }]);
    assert.equal('body' in hit,false);
    await assert.rejects(q(`insert into evidence (principle_id,rev,edition_id,pdf_page) values ('a',1,'second',3)`),/frozen/);
    assert.deepEqual(await query({ manufacturer:'other' }),[]);
    assert.deepEqual(await query({ model:'fixture-b' }),[]);
    assert.deepEqual(await query({ condition:'heavy' }),[]);
    assert.deepEqual(await query({ adjustments:[] }),[]);
    assert.deepEqual(await query({}, { facts:{ rear:'three-link' } }),[]);
    const result = await runEngineeringAssist(normalInput,mock({
      retrieve: options => asUser('reader_test', () => reader(options)),
      grounded: async () => ({ actions:[{ ...direct, evidenceIds:['0:a@1'] }] }),
      verify: async () => ({supported:true,classification:'DIRECT',supportingIds:['0:a@1']}),
    }));
    assert.equal(result.status,'grounded');
    assert.deepEqual(result.actions[0].citations,hit.citations);
  });
  await t.test('wingless, torsion, three-link, dirt Legends, RC and simulator scopes stay isolated', async () => {
    for (const id of ['wing','coil','dwarf','road','universal','sequence','disrupts','keyword']) await approve(id);
    await approve('rc',1,rcHash,'rc');
    await approve('sim',1,simHash,'sim');
    const lightning = { raceClass:'Lightning Sprints',adjustments:['top-wing','front-coil-spring'] };
    assert.deepEqual(ids(await query(lightning,{ facts:{wing:'wingless',front:'torsion'} })),['universal']);
    assert.deepEqual(new Set(ids(await query(lightning,{ facts:{wing:'winged',front:'coil'} }))),new Set(['wing','coil','universal']));
    assert.deepEqual(ids(await query({raceClass:'Dwarf Cars'},{facts:{rear:'three-link'}})),['universal']);
    assert.deepEqual(ids(await query({raceClass:'Legends',model:'fixture-b'})),['universal']);
    assert.deepEqual(ids(await query({raceClass:'road_formula_winged',discipline:'road_course',model:'fixture-b'})),['road','universal']);
    assert.deepEqual(ids(await query({raceClass:'RC Oval',discipline:'rc',domain:'rc'})),['rc']);
    assert.deepEqual(ids(await query({raceClass:'sim-f3',discipline:'road_course',domain:'simulation'})),['sim']);
    assert.deepEqual(await query({raceClass:'RC Oval',discipline:'rc',domain:'real'}),[]);
    assert.equal((await query({}, {facts:{rear:'four-link',earlierPhase:'entry',earlierSymptom:'tight'}}))[0].id,'sequence');
    assert.ok(!ids(await query({}, {protected:['mid']})).includes('disrupts'));
    assert.ok(ids(await query({}, {search:'motion ratio'})).includes('keyword'));
  });
  await t.test('conflicts withhold both sides pending review, and withdrawal tombstones older approvals', async () => {
    await approve('b',1,secondHash,'second');
    await q("insert into conflict (left_id,right_id,details) values ('a','b','Opposite direction on compatible hardware')");
    assert.ok(!(await query()).some(item => ['a','b'].includes(item.id)));
    await asUser('reviewer_test',() => q(`select ${schema}.resolve_conflict(1,'a',1,'Synthetic comparison')`));
    assert.ok(ids(await query()).includes('a'));
    await asUser('reviewer_test',() => status('a',1,'withdrawn'));
    assert.ok(!(await query()).some(item => ['a','b'].includes(item.id)));
    await assert.rejects(approve('a',1),/Invalid review transition/);
    await approve('a',2);
    assert.ok(!ids(await query()).includes('a'));
    await asUser('reviewer_test',() => q(`select ${schema}.resolve_conflict(1,'a',2,'Reviewed revised scope')`));
    assert.equal((await query()).find(item => item.id === 'a').rev,2);
    await asUser('reviewer_test',() => status('a',2,'withdrawn'));
    assert.ok(!ids(await query()).includes('a'));
  });
  await t.test('duplicate PDF upload preserves aliases and page count; text twins stay distinct', async () => {
    const folder = mkdtempSync(join(tmpdir(),'engineering-test-'));
    const file = join(folder,'reference.pdf');
    const twin = join(folder,'twin.pdf');
    try {
      writeFileSync(file,'%PDF-1.4 fixture');
      writeFileSync(twin,'%PDF-1.4 different bytes');
      let extraction = 0;
      const extract = () => { extraction++; return [{ body:'Load transfer references. '.repeat(10) }, { body:'' }]; };
      const options = { file, title:'Synthetic intake',filename:'first.pdf',extract };
      const first = await ingestPdf(db,options);
      const repeated = await ingestPdf(db,{ ...options,filename:'alias.pdf' });
      const similar = await ingestPdf(db,{ ...options,file:twin,filename:'twin.pdf' });
      assert.equal(first.editionId,repeated.editionId);
      assert.equal(repeated.duplicate,true);
      assert.notEqual(first.editionId,similar.editionId);
      assert.equal(extraction,2);
      assert.equal((await q('select duplicate_of from edition where id=$1',[similar.editionId])).rows[0].duplicate_of,first.editionId);
      assert.equal((await q('select count(*)::int as n from upload where edition_id=$1',[first.editionId])).rows[0].n,2);
      assert.equal((await q('select extraction from page where edition_id=$1 and pdf_page=2',[first.editionId])).rows[0].extraction,'missing');
      assert.equal((await q('select topic_id from extraction_candidate where edition_id=$1',[first.editionId])).rows[0].topic_id,'transfer');
    } finally {
      for (const path of [file,twin]) if (existsSync(path)) unlinkSync(path);
      rmdirSync(folder);
    }
  });
});

test('production and testing Setup Assist entry points have no engineering repository import or flag', () => {
  const runtime = [
    'supabase/functions/get-suggestions/index.ts', 'supabase/config.toml',
    'src/components/SetupDashboard.tsx', 'supabase/functions/track-trace-setup-context/index.ts',
  ].map(path => readFileSync(path,'utf8')).join('\n');
  assert.doesNotMatch(runtime,/engineering-repository|onlyfast_engineering|ONLYFAST_ENGINEERING_REPOSITORY_ENABLED/);
  assert.match(readFileSync('.vercelignore','utf8'),/^qa$/m);
});
