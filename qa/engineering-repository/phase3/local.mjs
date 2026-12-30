import { cpSync, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { auditArchive, disciplines, generateScenarios } from './scenarios.mjs';
import { evaluationRunner, livePlan } from './evaluation.mjs';
import { corpusCoverage, originalShortlist } from './coverage.mjs';
import { runNegativeControls } from './negative.mjs';
import { addSourceShortlist, initializeStore, markReady, runId, storeBatch, unblindCompleted } from './store.mjs';
import { reviewServer } from './server.mjs';
import { approvedRetriever } from './retrieval.mjs';

const phase2Marker='.onlyfast-engineering-phase2';
const marker='.onlyfast-engineering-phase3';
async function lineage(db) {
  const {rows:[counts]}=await db.query(`select
    (select count(*)::int from onlyfast_engineering.principle) drafts,
    (select count(*)::int from onlyfast_engineering.phase2_relation) relationships,
    (select count(*)::int from onlyfast_engineering.phase2_calculation) calculations,
    (select count(*)::int from onlyfast_engineering.approved_revision) approved,
    (select md5(coalesce(string_agg(principle_id||':'||rev||':'||digest,'|' order by principle_id,rev),'')) from onlyfast_engineering.revision_identity) version`);
  return counts;
}
function emit(value){console.log(JSON.stringify(value,(_,item)=>typeof item==='bigint'?String(item):item,2));}
function idGroups(rows,stats) {
  return Object.fromEntries([...Map.groupBy(rows,row=>row.discipline)].map(([discipline,group])=>[discipline,{
    name:disciplines[discipline],scenarios:group.length,classes:new Set(group.map(row=>row.raceClass)).size,
    handlingVectors:new Set(group.map(row=>JSON.stringify(row.feedback))).size,
    telemetryPresent:group.filter(row=>row.telemetry).length,
    byClass:Object.fromEntries([...Map.groupBy(group,row=>row.raceClass)].map(([id,items])=>[id,{
      scenarios:items.length,handlingVectors:new Set(items.map(row=>JSON.stringify(row.feedback))).size,
      confirmedFields:[...new Set(items.flatMap(item=>Object.keys(item.vehicle.adjustments)))].sort(),
    }])),
    metrics:stats[discipline],
  }]));
}

async function initialize(archive,baseline,target,pilot=false){
  if(!archive||!baseline||!target)throw new Error('Supply Phase 3 archive, closed Phase 2 directory and new Phase 3 directory');
  const audit=auditArchive(archive);
  const matrix=generateScenarios(audit);
  const original=realpathSync(baseline);
  const absolute=join(realpathSync(dirname(resolve(target))),basename(resolve(target)));
  if(!existsSync(join(original,phase2Marker))||existsSync(join(original,marker))||existsSync(absolute)||
      !relative(original,absolute).startsWith('..'))throw new Error('Use a new directory outside Phase 2');
  cpSync(original,absolute,{recursive:true,force:false,errorOnExist:true});
  const db=new PGlite(absolute);
  try{
    const before=await lineage(db);
    if(before.drafts!==200||before.relationships!==26||before.calculations!==14||before.approved!==0){
      throw new Error('Unexpected Phase 2 lineage');
    }
    const accounts=await initializeStore(db);
    const credentials=join(absolute,'reviewer-access.private.json');
    writeFileSync(credentials,JSON.stringify(accounts,null,2)+'\n',{mode:0o600,flag:'wx'});
    await addSourceShortlist(db,await originalShortlist(db));
    // The copied approval ledger is frozen for this run. Empty eligibility was independently
    // checked above. Synthetic source exercises travel through a separately labelled fixture map.
    const evaluate=evaluationRunner({retrieve:await approvedRetriever(db),exerciseFixtures:true});
    const selected=pilot?matrix.filter(row=>row.variant==='baseline').slice(0,60):matrix;
    const stats={};
    let invalid=0,responses=0,groundedFixtureResponses=0,calculatedResponses=0;
    const batch=[];
    for(const scenario of selected){
      const answers=await evaluate(scenario);
      for(const item of answers){
        if(item.inputHash!==scenario.inputHash)throw new Error('Scenario inputs diverged');
        responses++;
        if(!item.check.pass)invalid++;
        if(item.check.citations.length)groundedFixtureResponses++;
        if(item.modelAnswer.calculations.length)calculatedResponses++;
        const byArm=stats[scenario.discipline]??={};
        const h=byArm[item.arm]??={count:0,inputTokens:0,outputTokens:0,contextBytes:0,retrievalMs:0,calculationMs:0,responseMs:0,projectedCost:0};
        h.count++;
        for(const name of Object.keys(h).filter(name=>name!=='count'))h[name]+=item.metrics[name];
      }
      batch.push({scenario,ordinal:responses/3,answers});
      if(batch.length===100){await storeBatch(db,batch);batch.length=0;}
    }
    if(batch.length)await storeBatch(db,batch);
    const controls=runNegativeControls(matrix);
    if(!pilot)await storeBatch(db,[{scenario:controls.control,ordinal:selected.length+1,answers:controls.responses}]);
    const corpus=await corpusCoverage(db);
    const final=await lineage(db);
    if(JSON.stringify(before)!==JSON.stringify(final))throw new Error('Phase 2 lineage changed');
    const report={runId,mode:pilot?'pilot':'test-double',archive:audit.summary,nominalScenarios:selected.length,
      nominalResponses:responses,nominalFailures:invalid,groundedFixtureResponses,calculatedResponses,
      negativeControls:controls.rejected,negativeDashboardScenarios:pilot?0:1,billedCost:0,
      metricsOrigin:{tokens:'UTF-8 length estimate',latency:'measured local stub execution',cost:'projection only'},
      lineage:final,disciplines:idGroups(selected,stats),corpus,live:livePlan(matrix)};
    await markReady(db,report);
    writeFileSync(join(absolute,marker),'OnlyFast Phase 3 private local sandbox\n',{flag:'wx'});
    emit({...report,directory:absolute,reviewerCredentialsFile:credentials});
  } finally{await db.close();}
}

async function main([command,path,...args]){
  if(command==='audit'){
    const audit=auditArchive(path);
    const scenarios=generateScenarios(audit);
    emit({archive:audit.summary,scenarios:scenarios.length,disciplines:idGroups(scenarios,{}),live:livePlan(scenarios)});
    return;
  }
  if(command==='build'||command==='pilot')return initialize(path,args[0],args[1],command==='pilot');
  if(!path||!existsSync(join(path,marker)))throw new Error('Expected a completed private Phase 3 directory');
  const db=new PGlite(path);
  if(command==='serve'){
    const port=args[1]==null?4737:Number(args[1]);
    if(!Number.isSafeInteger(port)||port<1024||port>65535)throw new Error('Invalid review port');
    const server=reviewServer(db,{library:args[0]});
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
    console.log('OnlyFast review listening on http://127.0.0.1:'+port);
    const close=()=>server.close(()=>{void db.close();});
    process.once('SIGINT',close);process.once('SIGTERM',close);
    return;
  }
  try{
    if(command==='report')emit((await db.query('select report from onlyfast_phase3.run where ready')).rows[0].report);
    else if(command==='unblind')emit(await unblindCompleted(db));
    else throw new Error('Use audit, build, pilot, serve, report or unblind');
  } finally{await db.close();}
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main(process.argv.slice(2));
