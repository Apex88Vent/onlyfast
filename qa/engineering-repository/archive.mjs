import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { additionalDrafts } from './additional-drafts.mjs';
import { appClasses, addDrafts, addPages, hash, initializeCatalog, insertRows, makePage, schema } from './intake.mjs';

const profiles = {
  hyper: ['Lightning Sprints','hyper','hyper-lightning'],
  harris: ['Modified','harris','harris-2007-2015'],
  shaw: ['Modified','larry-shaw','shaw-modified'],
  x: ['micro_sprint','hyper','hyper-x4-x7'],
  old: ['micro_sprint','hyper','hyper-2002-06'],
  f308: ['road_formula_winged','dallara','dallara-f308'],
  f317: ['road_formula_winged','dallara','dallara-f317'],
};
const axle = ['Dwarf Cars','Modified','Lightning Sprints','micro_sprint','Winged Sprint Cars',
  'Non-Wing Sprint Cars','Late Model','Pavement Late Model'];
const formula = ['road_formula_winged'];
const proto = ['road_prototypes','Prototype'];
const road = ['GT3','GT4','road_gt3','road_gt4','road_spec_miata','Production Track Car','Touring Car','road_tcr'];
const groups = {
  stock: ['Pavement Late Model'], rc: ['RC Oval'], road, axle,
  kart: ['Shifter Kart','Clutch Kart','road_karts'], formula, proto, car: [...road,...axle,...formula,...proto,'Legends'],
};
const manufacturers = {
  hyper: 'Hyper Racing', harris: 'Harris Auto Racing', 'larry-shaw': 'Larry Shaw Race Cars', dallara: 'Dallara',
};
const modelLabels = {
  'hyper-lightning': 'Hyper Lightning Sprint', 'harris-2007-2015': 'Harris Modified 2007–2015',
  'shaw-modified': 'Larry Shaw dirt Modified', 'hyper-x4-x7': 'X4–X7 wishbone', 'hyper-2002-06': 'Hyper 2002–06 torsion wingless',
  'dallara-f308': 'Dallara F308', 'dallara-f317': 'Dallara F317',
};
const directional = {
  'Raising the upper link': ['increase','lr-upper-link'],
  'lowering will decrease drive': ['decrease','lr-upper-link'],
};
const blocked = new Set(['B1-01','B1-16','B1-18','B2-32']);
const simulation = new Set(['B2-29','B2-35','B3-40','B3-41']);
const sourceNotes = {
  'B2-25': ['contradictory-directions','PDF page 7 gives conflicting rear damper directions. No damper direction imported from this page.'],
  'B3-51': ['mixed-baseline','PDF page 1 includes a conflicting baseline heading. Only the wingless setup-note lead was imported.'],
  'B2-26': ['incomplete','The canonical copy is a materials excerpt. The alternate is a contents listing.'],
  'B3-49': ['incomplete','Only a 17-page excerpt is available in the supplied index.'],
  'B1-16': ['unidentified','Chassis scope and publication provenance are unresolved.'],
  'B1-19': ['ocr','Selected copy is OCR-derived. Compare any equation or figure against the original PDF.'],
};
const knownMetadata = {
  'B1-19': { title: 'Tune to Win', authors: ['Carroll Smith'], year: 1978, publisher: 'Aero Publishers' },
  'B2-26': { title: 'Engineer to Win', authors: ['Carroll Smith'] },
  'B2-34': { title: 'Race Car Aerodynamics', authors: ['Joseph Katz'] },
  'B3-44': { title: 'The Karting Manual', authors: ['João Diniz Sanches'] },
  'B3-45': { title: 'Race Car Engineering and Mechanics', authors: ['Paul Van Valkenburgh'] },
  'B3-49': { title: 'Advanced Race Car Chassis Technology', authors: ['Bob Bolles'] },
};
const textAt = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const editionId = source => 'pdf-' + source.sha256;
function domain(source) {
  if (blocked.has(source.work) || (!source.canonical && source.scope === 'index only')) return 'unknown';
  return simulation.has(source.work) ? 'simulation' : source.work === 'B3-52' ? 'rc' : 'real';
}

function locate(source, pageNumber, anchor, indexed) {
  const page = indexed.get(source.work)?.get(pageNumber);
  if (!source.canonical || !page || pageNumber < 1 || pageNumber > source.pages) throw new Error('Source page missing: ' + source.work + ':' + pageNumber);
  return { edition_id: editionId(source), pdf_page: pageNumber,
    anchor_found: textAt(page.body).includes(textAt(anchor)), locator: anchor };
}

function packageScope(rule) {
  const profile = profiles[rule.group];
  const ids = profile ? [profile[0]] : groups[rule.group];
  if (!ids) throw new Error('Unmapped legacy group ' + rule.group);
  const facts = Object.fromEntries(rule.requires.split(',').filter(Boolean).map(pair => pair.split('=')));
  const trackCondition = facts.surface === 'smooth-slick' ? 'smooth-slick' : null;
  const surface = trackCondition ? 'dirt' : (facts.surface || null);
  delete facts.surface;
  if (facts.entry) {
    facts.earlierPhase = 'entry';
    facts.earlierSymptom = facts.entry === 'neutral' ? 'perfect' : facts.entry;
    delete facts.entry;
  }
  if (rule.group === 'old') Object.assign(facts, { wing: 'wingless', front: 'torsion' });
  if (rule.group === 'x') facts.rear = 'wishbone';
  if (rule.group === 'hyper' && !facts.wing) throw new Error('Hyper rule is missing an explicit wing restriction');
  const adjustments = {
    wing: 'top-wing', 'lr-upper': 'lr-upper-link', 'lr-lower': 'lr-lower-link',
    'rr-upper': 'rr-upper-link', 'rr-lower': 'rr-lower-link', 'lf-rebound': 'lf-rebound',
    'lr-rebound': 'lr-rebound', 'rr-shock': 'rr-shock',
  };
  const adjustment = adjustments[rule.topic] ||
    (rule.topic === 'springs' && facts.front === 'coil' ? 'front-coil-spring' : null);
  return { classification: profile ? 'chassis_model' : 'class', adjustment,
    scope: appClasses.filter(row => ids.includes(row.id)).map(row => ({
      race_class: row.id, discipline: row.discipline, manufacturer_id: profile?.[1], model_id: profile?.[2],
      phase: rule.phase === 'any' ? null : rule.phase, symptom: rule.symptom === 'any' ? null : rule.symptom,
      surface, track_condition: trackCondition, required_facts: facts,
    })) };
}

export function readArchive(root) {
  const sources = JSON.parse(readFileSync(join(root,'evidence','sources.json'),'utf8'));
  const current = new Map(sources.filter(source => source.canonical).map(source => [source.work,source]));
  const sql = new DatabaseSync(join(root,'evidence','editorial.sqlite'), { readOnly: true });
  const indexed = new Map();
  const batchDiscrepancies = [];
  try {
    if (sql.prepare('pragma integrity_check').get().integrity_check !== 'ok') throw new Error('SQLite integrity failure');
    const uploads = sql.prepare('select hash,filename,batch,work,pages from uploads').all();
    const inventory = new Map(sources.map(source => [source.sha256 + ':' + source.file,source]));
    if (inventory.size !== sources.length || uploads.length !== sources.length) throw new Error('Upload inventory count mismatch');
    for (const row of uploads) {
      const expected = inventory.get(row.hash + ':' + row.filename);
      if (!expected || expected.work !== row.work || expected.pages !== row.pages) throw new Error('Upload inventory mismatch');
      if (String(expected.batch) !== String(row.batch)) batchDiscrepancies.push({
        work:row.work, manifestBatch:expected.batch, indexBatch:Number(row.batch),
      });
    }
    const ocr = new Set(sql.prepare('select work,page from ocr_pages').all().map(row => row.work + ':' + row.page));
    for (const row of sql.prepare('select work,page,body from page_text').iterate()) {
      if (!current.has(row.work) || row.page < 1 || row.page > current.get(row.work).pages || !row.body?.trim()) {
        throw new Error('Invalid indexed page');
      }
      if (!indexed.has(row.work)) indexed.set(row.work,new Map());
      if (indexed.get(row.work).has(row.page)) throw new Error('Duplicate work/page in index');
      indexed.get(row.work).set(row.page,{ body: row.body, ocr: ocr.delete(row.work + ':' + row.page) });
    }
    if (ocr.size) throw new Error('OCR marker references missing page');
  } finally { sql.close(); }
  const lines = readFileSync(join(root,'evidence','rules.psv'),'utf8').trim().split(/\r?\n/);
  const columns = lines.shift().split('|');
  const drafts = lines.map((line,index) => {
    const pieces = line.split('|');
    if (pieces.length !== columns.length) throw new Error('Malformed source rule ' + (index + 1));
    const rule = Object.fromEntries(columns.map((key,i) => [key,pieces[i]]));
    const source = sources[Number(rule.work)];
    const ref = locate(source,Number(rule.page),rule.anchor,indexed);
    if (!ref.anchor_found) throw new Error('Source anchor missing at rule ' + (index + 1));
    const mapped = packageScope(rule);
    const [action, adjustment] = (rule.group === 'harris' && directional[rule.anchor]) || ['observe',mapped.adjustment];
    return {
      principle_id: 'archive-' + String(index + 1).padStart(3,'0'), rev: 1, topic_id: rule.topic,
      domain: domain(source), basis: rule.basis, tradeoffs: rule.limit,
      ...mapped, adjustment, action, evidence: [ref],
    };
  });
  const additions = additionalDrafts.map(([topic,work,page,anchor,classification,limits,basis,mechanism,expected_effect,tradeoffs],i) => {
    const { discipline, raceClass, manufacturer, model, ...facts } = limits;
    const source = current.get(work);
    const ref = locate(source,page,anchor,indexed);
    if (!ref.anchor_found) throw new Error('Supplemental anchor missing at ' + work + ':' + page);
    return { principle_id: 'extracted-' + String(i + 1).padStart(3,'0'), rev: 1, topic_id: topic,
      classification, domain: domain(source), basis, mechanism, expected_effect, tradeoffs,
      scope: [{ discipline,race_class:raceClass,manufacturer_id:manufacturer,model_id:model,required_facts:facts }],
      evidence: [ref] };
  });
  const declaredCoverage = readFileSync(join(root,'INDEX.md'),'utf8').split(/\r?\n/)
    .flatMap(line => line.match(/\|(\d+) \/ (\d+)\|(\d+)\|/)?.slice(1).map(Number) ?? []);
  const derivedCoverage = [...current.values()].flatMap(source => [
    indexed.get(source.work)?.size || 0, source.pages,
    drafts.filter(draft => draft.evidence[0].edition_id === editionId(source)).length,
  ]);
  if (declaredCoverage.join(',') !== derivedCoverage.join(',')) throw new Error('Archive coverage table disagrees with actual pages or drafts');
  const packageClasses = JSON.parse(readFileSync(join(root,'classes.json'),'utf8'));
  const knownClassPairs = new Set(appClasses.map(row => row.id + '/' + row.discipline));
  const classDrift = Object.entries(packageClasses).flatMap(([id,values]) => values.map(d => id + '/' + d))
    .filter(pair => !knownClassPairs.delete(pair));
  const canonicalPages = [...current.values()].reduce((sum,source) => sum + source.pages,0);
  const searchable = [...indexed.values()].reduce((sum,pages) => sum + pages.size,0);
  return { sources,current,indexed,drafts,additions,stats: {
    uploads: sources.length, works: current.size, uploadedPages: sources.reduce((sum,source) => sum + source.pages,0),
    uniqueHashes: new Set(sources.map(source => source.sha256)).size, canonicalPages, searchable,
    missingPages: canonicalPages - searchable, packageDrafts: drafts.length, newDrafts: additions.length,
    packageOnlyClassPairs: classDrift, appOnlyClassPairs: [...knownClassPairs], batchDiscrepancies,
  } };
}

export async function importArchive(db, archive) {
  return db.transaction(async tx => {
    await initializeCatalog(tx);
    const { sources, current, indexed, drafts, additions } = archive;
    const canonical = [...current.values()];
    await insertRows(tx,'manufacturer','id,name',Object.entries(manufacturers).map(([id,name]) => ({id,name})));
    await insertRows(tx,'chassis_model','manufacturer_id,id,name',Object.values(profiles).map(([,manufacturer_id,id]) =>
      ({ manufacturer_id,id,name:modelLabels[id] })));
    await insertRows(tx,'work','id,title,publisher,publication_year',canonical.map(source => ({
      id: source.work, title: knownMetadata[source.work]?.title || source.title, publisher: knownMetadata[source.work]?.publisher,
      publication_year: knownMetadata[source.work]?.year,
    })));
    for (const [work_id, metadata] of Object.entries(knownMetadata)) {
      for (const [index,name] of metadata.authors.entries()) {
        const id = 'author-' + hash(name);
        await insertRows(tx,'contributor','id,name',[{id,name}]);
        await insertRows(tx,'work_contributor','work_id,contributor_id,credit_order',[{work_id,contributor_id:id,credit_order:index+1}]);
      }
    }
    for (const kind of [canonical,sources.filter(source => !source.canonical)]) {
      await insertRows(tx,'edition','id,work_id,sha256,page_count,label,source_domain,integrity_note,duplicate_of',
        kind.map(source => ({ id:editionId(source), work_id:source.work, sha256:source.sha256, page_count:source.pages,
          label:source.work === 'B1-19' && source.canonical ? '1978 OCR copy' : null, source_domain:domain(source),
          integrity_note:source.scope, duplicate_of:source.canonical || source.sha256 === current.get(source.work).sha256
            ? null : editionId(current.get(source.work)) })));
    }
    await insertRows(tx,'upload','edition_id,filename',sources.map(source => ({ edition_id:editionId(source),filename:source.file })));
    const pages = canonical.flatMap(source => Array.from({ length: source.pages }, (_,i) =>
      makePage(editionId(source), source.pages, i + 1, indexed.get(source.work)?.get(i + 1))));
    await addPages(tx,pages);
    await insertRows(tx,'source_issue','edition_id,issue,details',canonical.flatMap(source => {
      const issues = [];
      if (sourceNotes[source.work]) issues.push(sourceNotes[source.work]);
      if (blocked.has(source.work)) issues.push(['evidence-hold','Bibliography, scope, or source content is insufficient.']);
      if (simulation.has(source.work)) issues.push(['simulation-only','Exclude from real vehicle and RC advice.']);
      if (indexed.get(source.work).size < source.pages) issues.push(['missing-text',
        String(source.pages - indexed.get(source.work).size) + ' page(s) lack an indexed text body.']);
      return issues.map(([issue,details]) => ({ edition_id:editionId(source),issue,details }));
    }));
    await addDrafts(tx,[...drafts,...additions]);
  });
}

export async function report(db) {
  const one = async statement => (await db.query(statement)).rows[0];
  const counts = await one(`select
    (select count(*)::int from ${schema}.work) works,
    (select count(*)::int from ${schema}.edition) editions,
    (select count(*)::int from ${schema}.upload) uploads,
    (select count(*)::int from ${schema}.page where body is not null) indexed,
    (select count(*)::int from ${schema}.page where extraction='missing') blank,
    (select count(*)::int from ${schema}.page where extraction='ocr') ocr,
    (select count(*)::int from ${schema}.page where extraction='suspect') suspect,
    (select count(*)::int from ${schema}.extraction_candidate) leads,
    (select count(distinct (edition_id,pdf_page))::int from ${schema}.extraction_candidate) lead_pages,
    (select count(*)::int from ${schema}.principle) principles,
    (select count(*)::int from ${schema}.revision r where not exists
      (select from ${schema}.review e where (e.principle_id,e.rev) = (r.principle_id,r.rev))) pending,
    (select count(*)::int from ${schema}.approved_revision) approved`);
  const coverage = (await db.query(`select race_class,discipline,count(distinct principle_id)::int drafts
    from ${schema}.applicability where race_class is not null group by 1,2 order by 2,1`)).rows;
  const topics = (await db.query(`select t.id,count(distinct r.principle_id)::int drafts,
    count(distinct (c.edition_id,c.pdf_page)) filter (where c.edition_id is not null)::int leads
    from ${schema}.topic t left join ${schema}.extraction_candidate c on c.topic_id=t.id
    left join ${schema}.revision r on r.topic_id=t.id where t.parent_id is not null group by 1 order by 1`)).rows;
  return { ...counts, coverage, topics };
}
