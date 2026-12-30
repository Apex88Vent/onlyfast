import { readFileSync } from 'node:fs';
import { addDrafts, hash, insertRows, schema } from '../intake.mjs';
import { creditedAuthors, visualPages } from './bibliography.mjs';
import { calculations } from './calculations.mjs';
import { scanCorpus } from './corpus.mjs';
import { anchorReference, extraTopics, prepareDrafts } from './drafts.mjs';
import { prepareRelations } from './relationships.mjs';
import { ocrCoverage } from './ocr.mjs';

const extension = readFileSync(new URL('schema.sql',import.meta.url),'utf8');

export function preparePhase2(archive, review) {
  const prepared = prepareDrafts(archive,review);
  const scan = scanCorpus(archive);
  const relations = prepareRelations(archive,review,prepared);
  const formulas = Object.entries(calculations).map(([id,{work,page,anchor,compute,...specification}]) => ({
    id,...anchorReference(archive,work,page,anchor),specification,
  }));
  const scenarios = review.scenarios.map((scenario,index) => ({
    id:'review-'+String(index+1).padStart(2,'0'),
    context:scenario.context,complaint:scenario.complaint,expected:scenario.expected,forbidden:scenario.forbidden,
  }));
  if (!scenarios.length || scenarios.some(row => Object.values(row).some(value => typeof value !== 'string' || !value.trim()))) {
    throw new Error('Invalid scenario data');
  }
  const pageMetadata = Object.entries(visualPages).flatMap(([work,pages]) => Object.entries(pages)
    .filter(([page]) => archive.indexed.get(work)?.has(Number(page)))
    .map(([page,printed_label]) => ({edition_id:'pdf-'+archive.current.get(work).sha256,
      pdf_page:Number(page),printed_label,verification:'visual'})));
  return {...prepared, ...scan, relations, formulas, scenarios,pageMetadata};
}

export function referencesForVerification(prepared) {
  const lead = ({edition_id,pdf_page,locator},id) => ({id,sha256:edition_id.slice(4),page:pdf_page,anchor:locator});
  return [
    ...prepared.records.map(item => lead(item.draft.evidence[0],item.draft.principle_id)),
    ...prepared.supplement.map(item => lead(item,item.id)),
    ...prepared.relations.flatMap(relation => relation.members.map((member,index) => lead(member,relation.id+'-'+(index+1)))),
    ...prepared.formulas.map(formula => lead(formula,'formula-'+formula.id)),
  ];
}

export async function importPhase2(db, prepared, originalAudit) {
  const installed = (await db.query("select to_regclass('onlyfast_engineering.phase2_detail') is not null installed")).rows[0].installed;
  if (!installed) await db.exec(extension);
  const open = new Set(originalAudit?.issues.filter(i => i.draft).map(i => i.draft) || []);
  await db.transaction(async tx => {
    await insertRows(tx,'topic','id,label,parent_id',Object.entries(extraTopics).flatMap(([parent_id,topics]) =>
      topics.map(id => ({id,parent_id,label:id.replaceAll('-',' ')}))));
    await insertRows(tx,'topic','id,label,parent_id',[{id:'simulation',label:'simulation',parent_id:'analysis'}]);
    await insertRows(tx,'manufacturer','id,name',[{id:'swift',name:'Swift Engineering'}]);
    await insertRows(tx,'chassis_model','manufacturer_id,id,name',[{manufacturer_id:'swift',id:'swift-014-a',name:'Swift Atlantic 014.a'}]);
    await insertRows(tx,'racing_class','id,discipline,domain',[{id:'Pavement Late Model',discipline:'pavement_oval',domain:'simulation'}]);
    await addDrafts(tx,prepared.records.map(item => item.draft));
    await insertRows(tx,'phase2_detail','principle_id,rev,level,evidence_class,record_type,component,effects,incompatible,units,complexity,reversible,family',
      prepared.records.map(item => item.detail));
    await insertRows(tx,'phase2_page_scan','edition_id,pdf_page,disposition,topics,signal_count',prepared.pages);
    await insertRows(tx,'phase2_lead','edition_id,pdf_page,start_offset,end_offset,topics,signals',prepared.leads);
    await insertRows(tx,'phase2_page_metadata','edition_id,pdf_page,printed_label,verification',prepared.pageMetadata);
    const credits = Object.entries(creditedAuthors).flatMap(([work_id,names]) =>
      names.map((name,index) => ({id:'author-'+hash(name),name,work_id,credit_order:index+1})));
    await insertRows(tx,'contributor','id,name',credits);
    await insertRows(tx,'work_contributor','work_id,contributor_id,credit_order',
      credits.map(({id,...credit}) => ({...credit,contributor_id:id})));
    await insertRows(tx,'phase2_relation','id,kind,state,explanation',prepared.relations);
    await insertRows(tx,'phase2_relation_member','relation_id,position,principle_id,edition_id,pdf_page,locator',
      prepared.relations.flatMap(item => item.members.map((member,index) => ({...member,relation_id:item.id,position:index+1}))));
    // Only the directly contradictory Driver61 statements are jointly blocked by the Phase 1 ledger.
    // The broader editorial disagreement must not suppress valid equilibrium physics.
    const conflict = prepared.relations.find(relation => relation.id === 'review-relation-4');
    const [left_id,right_id] = conflict.members.map(member => member.principle_id).sort();
    await insertRows(tx,'conflict','left_id,right_id,details',[{left_id,right_id,details:conflict.explanation}]);
    await insertRows(tx,'phase2_supplement','id,edition_id,pdf_page,principle_id,disposition,validation,editorial_note',
      prepared.supplement.map(item => ({...item,
        validation:originalAudit && !open.has(item.id) ? 'original-text-anchor' : 'indexed-anchor'})));
    await insertRows(tx,'phase2_scenario','id,context,complaint,expected,forbidden',prepared.scenarios);
    await insertRows(tx,'phase2_calculation','id,specification,edition_id,pdf_page,locator',prepared.formulas);
  });
}

export async function phase2Coverage(db) {
  const query = async (statement,args = []) => (await db.query(statement,args)).rows;
  const [summary] = await query(`select
    (select count(*)::int from ${schema}.work) works,
    (select count(*)::int from ${schema}.edition) editions,
    (select count(*)::int from ${schema}.page where body is not null) indexed,
    (select count(*)::int from ${schema}.phase2_page_scan) scanned,
    (select count(*)::int from ${schema}.phase2_page_scan where disposition='review-leads') lead_pages,
    (select count(*)::int from ${schema}.phase2_lead) leads,
    (select count(*)::int from ${schema}.phase2_detail) new_revisions,
    (select count(*)::int from ${schema}.principle where id not like 'p2-%') baseline,
    (select count(*)::int from ${schema}.revision r where not exists (select from ${schema}.review j where (j.principle_id,j.rev)=(r.principle_id,r.rev))) pending,
    (select count(*)::int from ${schema}.approved_revision) approved,
    (select count(*)::int from ${schema}.phase2_relation) relationships,
    (select count(*)::int from ${schema}.phase2_relation where kind='duplicate') duplicate_overlaps,
    (select count(*)::int from ${schema}.phase2_calculation) formulas,
    (select count(*)::int from ${schema}.phase2_scenario) attached_scenarios`);
  const [classes,disciplines,symptoms,works,relationships,supplement,levels,topics,scan] = await Promise.all([
    query(`select c.discipline,c.id,c.domain,count(distinct a.principle_id)::int drafts
      from ${schema}.racing_class c left join ${schema}.applicability a
      on (a.discipline,a.race_class,a.domain)=(c.discipline,c.id,c.domain)
      group by 1,2,3 order by drafts desc,1,2`),
    query(`select coalesce(discipline,'all compatible') discipline,domain,count(distinct principle_id)::int drafts
      from ${schema}.applicability group by 1,2 order by 2,1`),
    query(`select coalesce(symptom,'topic-led') symptom,count(distinct principle_id)::int drafts
      from ${schema}.applicability group by 1 order by 2 desc`),
    query(`select w.id,w.title,count(*)::int pages,count(*) filter(where s.disposition='no-text')::int no_text,
      count(*) filter(where p.extraction='suspect')::int suspect,
      count(*) filter(where s.disposition='metadata-only')::int metadata_only,
      count(*) filter(where s.disposition='review-leads')::int lead_pages,
      (select count(distinct x.principle_id)::int from ${schema}.evidence x where x.edition_id=e.id) drafts,
      (select coalesce(jsonb_agg(i.issue),'[]') from ${schema}.source_issue i where i.edition_id=e.id) issues
      from ${schema}.phase2_page_scan s join ${schema}.page p using(edition_id,pdf_page)
      join ${schema}.edition e on e.id=s.edition_id join ${schema}.work w on w.id=e.work_id
      group by w.id,w.title,e.id order by 1`),
    query(`select kind,count(*)::int count from ${schema}.phase2_relation group by 1 order by 1`),
    query(`select disposition,validation,count(*)::int count from ${schema}.phase2_supplement group by 1,2 order by 1,2`),
    query(`select level,count(*)::int count from ${schema}.phase2_detail group by 1 order by 1`),
    query(`select topic_id,count(distinct principle_id)::int drafts from ${schema}.revision group by 1 order by 1`),
    query(`select disposition,count(*)::int count from ${schema}.phase2_page_scan group by 1 order by 1`),
  ]);
  return {summary,classes,disciplines,symptoms,works,relationships,supplement,levels,topics,scan,ocr:await ocrCoverage(db)};
}

// Call through a private editorial login. Parameters are scoped against indexes, including
// secondary OR scopes, without multiplying queue rows for records with several sources.
export async function reviewQueue(db, {classId,subject,manufacturer,work,group,status = 'pending',limit = 50} = {}) {
  const {rows} = await db.query(`select r.principle_id,r.rev,r.topic_id,r.basis,d.level,d.evidence_class,d.family,
      coalesce(j.decision,'pending') status
    from ${schema}.revision r left join ${schema}.phase2_detail d using(principle_id,rev)
    left join lateral (select decision from ${schema}.review x
      where (x.principle_id,x.rev)=(r.principle_id,r.rev) order by id desc limit 1) j on true
    where ($1::text is null or exists(select from ${schema}.applicability a where (a.principle_id,a.rev)=(r.principle_id,r.rev) and a.race_class=$1))
      and ($2::text is null or r.topic_id=$2)
      and ($3::text is null or exists(select from ${schema}.applicability a where (a.principle_id,a.rev)=(r.principle_id,r.rev) and a.manufacturer_id=$3))
      and ($4::text is null or exists(select from ${schema}.evidence e join ${schema}.edition v on e.edition_id=v.id
        where (e.principle_id,e.rev)=(r.principle_id,r.rev) and v.work_id=$4))
      and ($5::text is null or coalesce(d.family,r.topic_id)=$5)
      and ($6::text is null or coalesce(j.decision,'pending')=$6)
    order by coalesce(d.family,r.topic_id),r.principle_id,r.rev desc
    limit least(greatest($7::int,1),200)`,[classId??null,subject??null,manufacturer??null,work??null,group??null,status,limit]);
  return rows;
}

export async function reviewRecord(db, id, {passages = false} = {}) {
  const q = async sql => (await db.query(sql,[id])).rows;
  const [revisions,scope,source,relations,decisions] = await Promise.all([
    q(`select r.principle_id,r.rev,r.topic_id,r.classification,r.domain,r.basis,r.mechanism,r.expected_effect,r.tradeoffs,
      r.action,r.adjustment,r.evidence_quality,r.confidence,r.disrupts, to_jsonb(d) detail
      from ${schema}.revision r left join ${schema}.phase2_detail d using(principle_id,rev)
      where principle_id=$1 order by r.rev desc`),
    q(`select * from ${schema}.applicability where principle_id=$1 order by rev desc,id`),
    q(`select x.rev,x.edition_id,w.title,ed.label,ed.sha256,x.pdf_page,coalesce(v.printed_label,p.printed_label) printed_label,x.locator,p.extraction,
      (select coalesce(jsonb_agg(a.name order by wc.credit_order),'[]') from ${schema}.work_contributor wc
        join ${schema}.contributor a on a.id=wc.contributor_id where wc.work_id=w.id) authors
      ${passages ? ',p.body' : ''} from ${schema}.evidence x
      join ${schema}.page p using(edition_id,pdf_page)
      left join ${schema}.phase2_page_metadata v using(edition_id,pdf_page) join ${schema}.edition ed on ed.id=x.edition_id
      join ${schema}.work w on w.id=ed.work_id where x.principle_id=$1
      order by x.rev desc,ed.id,x.pdf_page`),
    q(`select l.*,jsonb_agg(to_jsonb(m) order by m.position) members
      from ${schema}.phase2_relation l join ${schema}.phase2_relation_member m on m.relation_id=l.id
      where exists(select from ${schema}.phase2_relation_member z where z.relation_id=l.id and z.principle_id=$1) group by l.id`),
    q(`select rev,decision,rationale,actor,at from ${schema}.review where principle_id=$1 order by rev desc,id desc`),
  ]);
  return {revisions,scope,source,relations,decisions};
}

export async function reviseRecord(db, draft, detail) {
  return db.transaction(async tx => {
    const {rows} = await tx.query(`select id from ${schema}.principle where id=$1 for update`,[draft.principle_id]);
    if (!rows.length) throw new Error('Unknown principle');
    const {rows:[{rev}]} = await tx.query(`select max(rev)+1 rev from ${schema}.revision where principle_id=$1`,[draft.principle_id]);
    await addDrafts(tx,[{...draft,rev}]);
    if (detail) await insertRows(tx,'phase2_detail','principle_id,rev,level,evidence_class,record_type,component,effects,incompatible,units,complexity,reversible,family',
      [{...detail,principle_id:draft.principle_id,rev}]);
    return rev;
  });
}

export async function decideReview(db,{id,rev,decision,rationale,inspected = {}}) {
  const {rows} = await db.query(`select ${schema}.record_review($1,$2,$3,$4,$5) decision_id`,[id,rev,decision,rationale,inspected]);
  return rows[0].decision_id;
}
