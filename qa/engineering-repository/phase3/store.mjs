import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { scoreReview } from './validate.mjs';

const schema='onlyfast_phase3';
export const runId='phase3-offline';
const sqlFile=readFileSync(new URL('schema.sql',import.meta.url),'utf8');
const unknownVerifier='00'.repeat(32);
const unknownSalt='00'.repeat(16);
const roles=['CJ','Alan'];
const hashPassword=(password,salt)=>scryptSync(password,salt,32).toString('hex');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const indexBySlot=(rows)=>new Map(rows.map(item=>[item.slot,item]));

export async function initializeStore(db) {
  await db.exec(sqlFile);
  await db.query(`insert into ${schema}.run(id,provenance) values($1,'OFFLINE TEST DOUBLES')`,[runId]);
  const accounts={};
  for(const name of roles){
    const id=name.toLowerCase();
    const password=randomBytes(18).toString('base64url');
    const salt=randomBytes(16).toString('hex');
    await db.query(`insert into ${schema}.reviewer values($1,$2,$3,$4)`,[id,name,salt,hashPassword(password,salt)]);
    accounts[id]=password;
  }
  return accounts;
}
async function bulk(db,table,columns,rows) {
  for(let i=0;i<rows.length;i+=100){
    await db.query(`insert into ${schema}.${table} (${columns})
      select ${columns} from jsonb_populate_recordset(null::${schema}.${table},$1)`,[JSON.stringify(rows.slice(i,i+100))]);
  }
}
export async function storeBatch(db,items) {
  return db.transaction(async tx=>{
    await bulk(tx,'scenario','id,run_id,ordinal,discipline,race_class,variant,data',items.map(({scenario,ordinal})=>({
      id:scenario.id,run_id:runId,ordinal,discipline:scenario.discipline,race_class:scenario.raceClass,variant:scenario.variant,data:scenario,
    })));
    await bulk(tx,'response','scenario_id,arm,input_hash,answer,formatted,validation,metrics',items.flatMap(({scenario,answers})=>
      answers.map(item=>({scenario_id:scenario.id,arm:item.arm,input_hash:item.inputHash,answer:item.modelAnswer,
        formatted:item.formatted,validation:item.check,metrics:item.metrics}))));
  });
}
export async function markReady(db,report) {
  await db.query(`update ${schema}.run set ready=true,report=$1 where id=$2`,[report,runId]);
}
export async function authenticate(db,username,password) {
  if(typeof username!=='string'||typeof password!=='string'||username.length>16||password.length>100)return null;
  const {rows:[row]}=await db.query(`select id,display_name,salt,verifier from ${schema}.reviewer where id=$1`,[username.trim().toLowerCase()]);
  const matched=timingSafeEqual(Buffer.from(hashPassword(password,row?.salt||unknownSalt),'hex'),
    Buffer.from(row?.verifier||unknownVerifier,'hex'));
  return row&&matched?{id:row.id,name:row.display_name}:null;
}
export async function addSourceShortlist(db,sources) {
  return db.transaction(async tx=>{
    for(const source of sources){
      const {rows:[row]}=await tx.query(`insert into ${schema}.source(edition_id,pdf_page,title,author,sha256,filename,printed_page)
        values($1,$2,$3,$4,$5,$6,$7) on conflict(edition_id,pdf_page) do update set title=excluded.title returning id`,
      [source.edition_id,source.pdf_page,source.title,source.author,source.sha256,source.filename,source.printed_page]);
      await tx.query(`insert into ${schema}.source_assignment values($1,$2,$3) on conflict do nothing`,
        [source.discipline,source.raceClass||null,row.id]);
    }
  });
}

export async function catalog(db,reviewer){
  const {rows}=await db.query(`with own as (
      select scenario_id,count(*)::int n from ${schema}.latest_review where reviewer_id=$1 group by 1
    ), metric as (
      select s.discipline,s.race_class,round(avg((r.metrics->>'responseMs')::numeric),2) latency_ms,
        round(avg((r.metrics->>'inputTokens')::numeric),0) estimated_input_tokens,
        count(*) filter(where r.validation->>'pass'='false')::int failed_responses
      from ${schema}.scenario s join ${schema}.response r on r.scenario_id=s.id group by 1,2
    )
    select s.discipline,s.race_class,min(s.data->>'label') race_class_label,
      count(*)::int total,count(*) filter(where own.n=3)::int completed,
      coalesce(sum(own.n),0)::int reviews,m.latency_ms,m.estimated_input_tokens,m.failed_responses
    from ${schema}.scenario s left join own on own.scenario_id=s.id join metric m using(discipline,race_class)
    join ${schema}.run r on r.id=s.run_id and r.ready
    group by s.discipline,s.race_class,m.latency_ms,m.estimated_input_tokens,m.failed_responses order by 1,2`,[reviewer.id]);
  return rows;
}

export async function casesFor(db,reviewer,{discipline,raceClass,filter='all'}){
  if(!['all','unreviewed','failed','disagreement'].includes(filter))throw new Error('Unknown review filter');
  const {rows}=await db.query(`with target as (
      select s.* from ${schema}.scenario s join ${schema}.run r on r.id=s.run_id and r.ready
      where s.discipline=$1 and s.race_class=$2
    ), progress as(
      select j.scenario_id,j.reviewer_id,count(*)::int n from ${schema}.latest_review j join target t on t.id=j.scenario_id group by 1,2
    ), divergent as (
      select distinct a.scenario_id from target t join ${schema}.assignment a on a.scenario_id=t.id
      join ${schema}.assignment b on b.response_id=a.response_id and a.reviewer_id<>b.reviewer_id
      join ${schema}.latest_review x on (x.reviewer_id,x.scenario_id,x.slot)=(a.reviewer_id,a.scenario_id,a.slot)
      join ${schema}.latest_review y on (y.reviewer_id,y.scenario_id,y.slot)=(b.reviewer_id,b.scenario_id,b.slot)
      join progress px on (px.scenario_id,px.reviewer_id)=(a.scenario_id,a.reviewer_id) and px.n=3
      join progress py on (py.scenario_id,py.reviewer_id)=(b.scenario_id,b.reviewer_id) and py.n=3
      where x.verdict<>y.verdict or abs(coalesce(x.score,0)-coalesce(y.score,0))>=20
    )
    select s.id,s.variant,s.data->'feedback' feedback,s.data->'zones' zones,s.data->'track'->>'label' track,
      coalesce(p.n,0) completed,d.scenario_id is not null disagreement,
      exists(select from ${schema}.response r where r.scenario_id=s.id and r.validation->>'pass'='false') failed
    from target s left join progress p on p.scenario_id=s.id and p.reviewer_id=$3 left join divergent d on d.scenario_id=s.id
    order by s.ordinal`,[discipline,raceClass,reviewer.id]);
  return rows.filter(row=>filter==='all'||(filter==='unreviewed'&&row.completed<3)||(filter==='failed'&&row.failed)||
    (filter==='disagreement'&&row.disagreement)).map(({zones,...row})=>({
    ...row,handling:zones.map(zone=>row.feedback[zone.key]),
  }));
}

function shuffled(values){
  const copy=[...values];
  for(let i=copy.length-1;i>0;i--){const j=randomInt(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}
const cleanAction=action=>({field:action.field,target:action.target,text:action.text,mode:action.mode,tradeoff:action.tradeoff});
export async function inspectCase(db,reviewer,id){
  return db.transaction(async tx=>{
    const {rows:[row]}=await tx.query(`select s.data from ${schema}.scenario s join ${schema}.run r on r.id=s.run_id and r.ready
      where s.id=$1 for update of s`,[id]);
    if(!row)return null;
    const assignment=await tx.query(`select slot from ${schema}.assignment where reviewer_id=$1 and scenario_id=$2`,[reviewer.id,id]);
    if(!assignment.rows.length){
      const {rows:responses}=await tx.query(`select id from ${schema}.response where scenario_id=$1 order by arm`,[id]);
      if(responses.length!==3)throw new Error('Incomplete comparison');
      await bulk(tx,'assignment','reviewer_id,scenario_id,slot,response_id',
        shuffled(responses).map((response,i)=>({reviewer_id:reviewer.id,scenario_id:id,slot:i+1,response_id:response.id})));
    }
    const {rows:answers}=await tx.query(`select a.slot,r.answer,r.validation from ${schema}.assignment a
      join ${schema}.response r on r.id=a.response_id where a.reviewer_id=$1 and a.scenario_id=$2 order by a.slot`,[reviewer.id,id]);
    const {rows:history}=await tx.query(`select j.id::text version,j.slot,j.verdict,j.scores,j.score,j.critical,j.notes,
      j.created,c.proposed_guidance,c.rationale,c.evidence
      from ${schema}.review_event j left join ${schema}.correction c on c.event_id=j.id
      where j.reviewer_id=$1 and j.scenario_id=$2 order by j.id desc`,[reviewer.id,id]);
    const latest=indexBySlot([...history].reverse());
    const {rows:sources}=await tx.query(`select distinct s.id,s.title,s.author,s.pdf_page,s.printed_page
      from ${schema}.source s join ${schema}.source_assignment x on x.source_id=s.id
      where x.scenario_discipline=$1 and (x.race_class is null or x.race_class=$2) order by s.title,s.pdf_page`,
    [row.data.discipline,row.data.raceClass]);
    const {request,inputHash,vehicle,...visible}=row.data;
    return {scenario:{...visible,hardware:{manufacturer:vehicle.manufacturer||null,model:vehicle.model||null,
      surface:vehicle.surface,facts:vehicle.facts,adjustments:Object.keys(vehicle.adjustments)}},sources,
      history,answers:answers.map(({slot,answer,validation})=>({slot,text:answer.text,decision:answer.decision,
        actions:answer.actions.map(cleanAction),calculations:answer.calculations,
        validation:{...validation,citations:validation.citations.map(({id,...citation})=>citation)},review:latest.get(slot)||null}))};
  });
}

export async function saveReview(db,reviewer,payload){
  const {scenarioId,slot,verdict,scores,notes='',version=null,correction=null}=payload;
  if(typeof scenarioId!=='string'||!Number.isInteger(slot)||slot<1||slot>3||
    !['correct','needs-edits','conditional','reject'].includes(verdict)||typeof notes!=='string'||notes.length>4000)throw new Error('Invalid review submission');
  return db.transaction(async tx=>{
    const {rows:[row]}=await tx.query(`select a.slot,r.validation,s.data,
      (select j.id::text from ${schema}.latest_review j where (j.reviewer_id,j.scenario_id,j.slot)=(a.reviewer_id,a.scenario_id,a.slot)) version
      from ${schema}.assignment a join ${schema}.scenario s on s.id=a.scenario_id join ${schema}.response r on r.id=a.response_id
      where a.reviewer_id=$1 and a.scenario_id=$2 and a.slot=$3 for update of a`,[reviewer.id,scenarioId,slot]);
    if(!row)throw new Error('This comparison is not assigned to this reviewer');
    if((row.version||null)!==version)throw new Error('Review changed in another tab. Reload the scenario.');
    const grade=scoreReview(scores,row.validation);
    if(grade.failed&&verdict!=='reject')throw new Error('A critical validation failure must be rejected');
    if(correction){
      if(typeof correction.guidance!=='string'||typeof correction.reasoning!=='string'||!correction.guidance.trim()||
        !correction.reasoning.trim()||correction.guidance.length>4000||correction.reasoning.length>4000||
        !Array.isArray(correction.sourceIds)||correction.sourceIds.length>8||correction.sourceIds.some(id=>!uuid.test(id)))throw new Error('Invalid correction');
    }
    const {rows:[saved]}=await tx.query(`insert into ${schema}.review_event(reviewer_id,scenario_id,slot,verdict,scores,score,critical,notes)
      values($1,$2,$3,$4,$5,$6,$7,$8) returning id::text version,score`,
    [reviewer.id,scenarioId,slot,verdict,scores,grade.score,grade.failed,notes.trim()]);
    if(correction){
      const {rows:sourceRefs}=await tx.query(`select distinct s.id,s.title,s.author,s.pdf_page from ${schema}.source s
        join ${schema}.source_assignment x on x.source_id=s.id where s.id=any($1::uuid[]) and
        x.scenario_discipline=$2 and (x.race_class is null or x.race_class=$3)`,
      [correction.sourceIds,row.data.discipline,row.data.raceClass]);
      if(sourceRefs.length!==new Set(correction.sourceIds).size)throw new Error('Invalid correction source scope');
      await tx.query(`insert into ${schema}.correction(event_id,reviewer_id,rationale,proposed_guidance,applicability,evidence)
        values($1,$2,$3,$4,$5,$6)`,[saved.version,reviewer.id,correction.reasoning.trim(),correction.guidance.trim(),{
        discipline:row.data.discipline,raceClass:row.data.raceClass,hardware:row.data.vehicle.facts,
        manufacturer:row.data.vehicle.manufacturer??null,model:row.data.vehicle.model??null,condition:row.data.track.selection,
        author:reviewer.name,origin:'private-review-correction',scenarioId,
      },sourceRefs]);
    }
    return saved;
  });
}

export async function sourceDetails(db,sourceId){
  if(!uuid.test(sourceId))return null;
  return (await db.query(`select * from ${schema}.source where id=$1`,[sourceId])).rows[0]||null;
}
export async function exportBlind(db,reviewer){
  const {rows}=await db.query(`select j.id::text version,j.scenario_id,j.slot,j.verdict,j.scores,j.score,j.critical,j.notes,j.created,
    s.discipline,s.race_class,c.proposed_guidance,c.rationale,c.applicability,c.evidence,c.state
    from ${schema}.review_event j join ${schema}.scenario s on s.id=j.scenario_id
    left join ${schema}.correction c on c.event_id=j.id where j.reviewer_id=$1 order by j.id`,[reviewer.id]);
  return {run:runId,reviewer:reviewer.name,reviews:rows,provenance:'offline review'};
}
export async function unblindCompleted(db) {
  return (await db.query(`with complete as(
      select scenario_id from ${schema}.latest_review group by scenario_id having count(*)=6 and count(distinct reviewer_id)=2
    )
    select s.discipline,s.race_class,r.arm,j.reviewer_id,j.verdict,j.score,j.critical,j.created,s.id scenario_id
    from complete x join ${schema}.scenario s on s.id=x.scenario_id join ${schema}.latest_review j on j.scenario_id=s.id
    join ${schema}.assignment a on (a.reviewer_id,a.scenario_id,a.slot)=(j.reviewer_id,j.scenario_id,j.slot)
    join ${schema}.response r on r.id=a.response_id order by s.ordinal,j.reviewer_id,r.arm`)).rows;
}
