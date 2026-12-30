import { classDefinitions, disciplines, zonesFor } from './scenarios.mjs';

const quantitativePhysics=new Set(['p2-roll-is-not-transfer','p2-aero-incidence-speed']);

export async function corpusCoverage(db) {
  const {rows}=await db.query(`select r.principle_id,r.topic_id,r.domain,a.discipline,a.race_class,a.manufacturer_id,a.model_id,
    a.required_facts,d.level,w.id work_id,w.title,
    (select exists(select from onlyfast_engineering.approved_revision v where (v.principle_id,v.rev)=(r.principle_id,r.rev))) approved
    from onlyfast_engineering.revision r join onlyfast_engineering.applicability a using(principle_id,rev)
    left join onlyfast_engineering.phase2_detail d using(principle_id,rev)
    left join onlyfast_engineering.evidence x using(principle_id,rev)
    left join onlyfast_engineering.edition e on e.id=x.edition_id
    left join onlyfast_engineering.work w on w.id=e.work_id`);
  const gaps={
    dirt_oval:'Obtain class- and chassis-specific manuals, measured suspension curves and tire data. Prioritize Dwarf three-link documentation.',
    pavement_oval:'Obtain current class manuals, race tire data, dampers and brake/oval setup guides.',
    road_course:'Obtain current model-specific homologation/setup sheets and measured aero, tire and track data.',
    motorcycle:'Obtain chassis and suspension manufacturer manuals, sag and geometry references, and calibrated rider-linked telemetry.',
    rc:'Obtain current manufacturer setup sheets and independent test data for buggy, short course and touring car.',
  };
  const profiles=classDefinitions.map(({raceClass,discipline,schema})=>{
    const domain=discipline==='rc'?'rc':'real';
    const admissible=rows.filter(row=>row.domain===domain&&(!row.discipline||row.discipline===discipline)&&
      (!row.race_class||row.race_class===raceClass)&&
      (discipline!=='motorcycle'||row.discipline==='motorcycle'||quantitativePhysics.has(row.principle_id)));
    const exact=admissible.filter(row=>row.race_class===raceClass);
    const available=admissible.filter(row=>row.work_id);
    const uniq=(items,key)=>new Set(items.map(item=>item[key]).filter(Boolean)).size;
    return {raceClass,discipline,setupSheet:schema.schemaId??schema.name,setupFieldCount:schema.fields.length,
      fields:schema.fields.map(({key,label,unit,activeWhen,legacy,options})=>({key,label,unit:unit??null,
        activeWhen:activeWhen??null,legacy:legacy??false,options:options?.map(item=>item.value)??null})),
      handling:zonesFor(discipline),exactDrafts:uniq(exact,'principle_id'),conditionalDrafts:uniq(admissible,'principle_id'),
      sourceWorks:[...new Map(available.map(item=>[item.work_id,item.title])).entries()].map(([id,title])=>({id,title})),
      manufacturerSpecificDrafts:uniq(exact.filter(row=>row.manufacturer_id),'principle_id'),
      manufacturerIds:[...new Set(exact.map(row=>row.manufacturer_id).filter(Boolean))],
      approved:uniq(admissible.filter(row=>row.approved),'principle_id'),
      approvedAdjustments:[],gap:raceClass==='Dwarf Cars'?'No Dwarf-specific setup manual or verified three-link tuning curves. '+gaps[discipline]:gaps[discipline]};
  });
  return {disciplineNames:disciplines,profiles,sourceDomainCounts:Object.fromEntries([...Map.groupBy(rows,row=>row.domain)]
    .map(([domain,group])=>[domain,new Set(group.map(row=>row.principle_id)).size])),
    trackInputs:['heavy','tacky','rubbered-in','dry-slick','dusty'],telemetry:'Setup Assist uses authorized, exact-session Track Trace / OnlyLaps. Fixtures use synthetic linked measured facts when assigned, with no assumption of compatibility where unavailable.'};
}

export async function originalShortlist(db){
  const targets=[
    ['dirt_oval',null,'B1-19',35],['dirt_oval','Dwarf Cars','B3-49',15],
    ['dirt_oval','Modified','B1-05',12],['dirt_oval','Lightning Sprints','B3-51',1],
    ['dirt_oval','micro_sprint','B1-17',9],['pavement_oval',null,'B3-49',17],
    ['road_course',null,'B3-43',49],['road_course','road_formula_winged','B1-06',13],
    ['motorcycle',null,'B3-48',20],['rc','RC Oval','B3-52',9],
  ];
  const sources=[];
  for(const [discipline,raceClass,work,page] of targets){
    const {rows:[row]}=await db.query(`select e.id edition_id,p.pdf_page,w.title,e.sha256,
      coalesce(v.printed_label,p.printed_label) printed_page,
      (select u.filename from onlyfast_engineering.upload u where u.edition_id=e.id order by u.filename limit 1) filename,
      (select string_agg(c.name,', ' order by wc.credit_order) from onlyfast_engineering.work_contributor wc
        join onlyfast_engineering.contributor c on c.id=wc.contributor_id where wc.work_id=w.id) author
      from onlyfast_engineering.work w join onlyfast_engineering.edition e on e.work_id=w.id
      join onlyfast_engineering.page p on p.edition_id=e.id left join onlyfast_engineering.phase2_page_metadata v using(edition_id,pdf_page)
      where w.id=$1 and p.pdf_page=$2 and e.duplicate_of is null and p.body is not null`,[work,page]);
    if(row?.filename)sources.push({...row,discipline,raceClass});
  }
  return sources;
}
