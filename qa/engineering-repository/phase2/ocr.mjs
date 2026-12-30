import { readFileSync } from 'node:fs';
import { cleanText, insertRows } from '../intake.mjs';

// Record supplemental OCR on the exact blank indexed page. The original page,
// original index and approval ledger stay intact even when OCR produces usable text.
export async function recoverOcr(db, inputs, engine) {
  if (!Array.isArray(inputs) || !inputs.length || typeof engine !== 'string' || !engine.trim()) {
    throw new Error('OCR input requires an engine and a batch of page results');
  }
  const empty = (await db.query(`select e.work_id,e.sha256,s.edition_id,s.pdf_page
    from onlyfast_engineering.phase2_page_scan s join onlyfast_engineering.edition e on e.id=s.edition_id
    where s.disposition='no-text'`)).rows;
  const byPage = new Map(empty.map(row=>[row.work_id+':'+row.pdf_page,row]));
  const seen = new Set();
  const rows = inputs.map(item=>{
    const key = item.work+':'+item.page;
    const ref = byPage.get(key);
    if (!ref || ref.sha256 !== item.sha256 || seen.has(key) || typeof item.text !== 'string' || item.text.length > 100_000) {
      throw new Error('Invalid OCR edition or page '+key);
    }
    seen.add(key);
    const body = cleanText(item.text) || null;
    const words = [...(body || '').matchAll(/\b\p{L}{3,}\b/gu)].length;
    return {edition_id:ref.edition_id,pdf_page:ref.pdf_page,body,words,source_sha256:ref.sha256,
      quality:!body ? 'no-text' : words < 20 ? 'sparse' : 'needs-review',engine};
  });
  await db.exec(readFileSync(new URL('ocr.sql',import.meta.url),'utf8'));
  await db.transaction(tx => insertRows(tx,'phase2_ocr','edition_id,pdf_page,body,words,source_sha256,quality,engine',rows));
  return ocrCoverage(db);
}

export async function ocrCoverage(db) {
  const {rows:[{installed}]} = await db.query("select to_regclass('onlyfast_engineering.phase2_ocr') is not null installed");
  if (!installed) return [];
  return (await db.query(`select e.work_id,o.quality,count(*)::int pages,sum(o.words)::int words
    from onlyfast_engineering.phase2_ocr o join onlyfast_engineering.edition e on e.id=o.edition_id
    group by 1,2 order by 1,2`)).rows;
}

export async function searchRecovery(db, query) {
  if (typeof query !== 'string' || !query.trim()) throw new Error('A page search is required');
  return (await db.query(`with q as (select websearch_to_tsquery('english',left($1,240)) term)
    select e.work_id,w.title,o.pdf_page,o.quality,o.words
    from onlyfast_engineering.phase2_ocr o join onlyfast_engineering.edition e on e.id=o.edition_id
    join onlyfast_engineering.work w on w.id=e.work_id cross join q
    where o.search_doc @@ q.term order by ts_rank(o.search_doc,q.term) desc,e.work_id,o.pdf_page limit 50`,[query])).rows;
}
