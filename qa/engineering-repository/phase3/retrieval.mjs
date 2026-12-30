import { scopeMatches } from './validate.mjs';

const physicalAcrossLayouts=new Set(['p2-roll-is-not-transfer','p2-aero-incidence-speed']);
const phaseFor = key => key.endsWith('_entry')?'entry':key.endsWith('_exit')?'exit':key==='road_high_speed_s_turns'?'mid':key;
const symptomFor = value => value==='understeer'?'tight':value==='oversteer'?'loose':value;

// Snapshot the private approval ledger for a reproducible offline run. A new run takes a
// new snapshot. Retrieval does not consult the editorial, OCR, supplemental or correction tables.
export async function approvedRetriever(db){
  const {rows}=await db.query(`select r.principle_id,r.rev,r.topic_id,r.classification,r.domain,r.basis,r.mechanism,r.expected_effect,
    r.tradeoffs,r.action,r.adjustment,r.confidence,r.disrupts,d.level,d.evidence_class,d.record_type,
    a.discipline,a.race_class,a.manufacturer_id,a.model_id,a.phase,a.symptom,a.surface,a.track_condition,a.required_facts,
    coalesce(d.incompatible,'{}') incompatible,
    (select jsonb_agg(e.citation order by e.edition_id,e.pdf_page) from onlyfast_engineering.verified_evidence e where e.review_id=r.review_id) citations
    from onlyfast_engineering.approved_revision r join onlyfast_engineering.applicability a using(principle_id,rev)
    left join onlyfast_engineering.phase2_detail d using(principle_id,rev)
    where d.record_type is distinct from 'exclusion'
    order by (a.model_id is not null) desc,(a.manufacturer_id is not null) desc,
      (a.race_class is not null) desc,(a.discipline is not null) desc,r.confidence desc,r.principle_id`);
  return async scenario=>{
    const evidence={};
    const seen=new Set();
    for(const row of rows){
      const physical=physicalAcrossLayouts.has(row.principle_id)&&row.level===1;
      const motorcycle=scenario.discipline==='motorcycle';
      if(motorcycle&&row.discipline!=='motorcycle'&&!physical)continue;
      if(seen.has(row.principle_id)||row.disrupts?.some(phase=>scenario.protected.some(key=>phaseFor(key)===phase)))continue;
      const targets=scenario.targets.filter(key=>key!=='road_straightaway'&&
        (row.phase==null||phaseFor(key)===row.phase)&&(row.symptom==null||symptomFor(scenario.feedback[key])===row.symptom));
      if(!targets.length)continue;
      const fields=Object.entries(scenario.vehicle.adjustments).filter(([,item])=>item.id===row.adjustment);
      if(row.adjustment&&!fields.length)continue;
      if(!row.symptom&&!fields.length)continue;
      // Generic records can resolve to the verified vehicle's current discipline only after domain,
      // supported hardware and required facts have all been checked.
      const scope={domain:row.domain,discipline:row.discipline||scenario.discipline,raceClass:row.race_class,
        manufacturer:row.manufacturer_id,model:row.model_id,surface:row.surface,trackCondition:row.track_condition,
        facts:row.required_facts,incompatible:row.incompatible,
        ...(physical?{level:1,kind:'physics',layouts:['four-wheel','two-wheel']}:{}),
      };
      if(!scopeMatches(scope,scenario)||!Array.isArray(row.citations)||!row.citations.length)continue;
      if(row.action!=='observe'&&scenario.discipline==='road_course'&&row.required_facts?.roadSpeed==null)continue;
      for(const [index,citation] of row.citations.entries()){
        const id=row.principle_id+'@'+row.rev+'-'+(index+1);
        evidence[id]={id,title:citation.title,edition:citation.edition||'Canonical edition',
          pdfPage:citation.pdfPage,author:citation.authors?.join(', ')||null,status:'approved',revision:row.rev,
          latestRevision:row.rev,scope,field:fields[0]?.[0]??null,zones:targets,directions:row.action==='observe'?[]:[row.action],
          supportsDirect:row.evidence_class!=='INFERRED',basis:row.basis,mechanism:row.mechanism,
          effect:row.expected_effect,tradeoffs:row.tradeoffs};
      }
      seen.add(row.principle_id);
      if(seen.size>=4)break;
    }
    return evidence;
  };
}
