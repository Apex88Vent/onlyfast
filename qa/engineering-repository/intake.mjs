import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SETUP_ASSIST_SCHEMAS } from '../../supabase/functions/_shared/setup-assist-schemas.generated.ts';
import { categories, detectors } from './topics.mjs';

export const schema = 'onlyfast_engineering';
export const hash = data => createHash('sha256').update(data).digest('hex');
export const cleanText = value => (value ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
export const appClasses = Object.entries(SETUP_ASSIST_SCHEMAS).flatMap(([id, value]) =>
  value.categories.map(discipline => ({ id, discipline, domain: discipline === 'rc' ? 'rc' : 'real' })));

// The keys and column lists come from this module, never from input data.
export async function insertRows(db, table, columns, rows) {
  if (!rows.length) return;
  const target = schema + '.' + table;
  for (let index = 0; index < rows.length; index += 100) {
    await db.query(`insert into ${target} (${columns}) select ${columns}
      from jsonb_populate_recordset(null::${target}, $1) on conflict do nothing`,
    [JSON.stringify(rows.slice(index, index + 100))]);
  }
}

export async function initializeCatalog(db) {
  await insertRows(db, 'racing_class', 'id,discipline,domain', [
    ...appClasses, { id: 'Legends', discipline: 'dirt_oval', domain: 'real' },
  ]);
  await insertRows(db, 'topic', 'id,label', Object.keys(categories).map(id => ({ id, label: id.replaceAll('_', ' ') })));
  await insertRows(db, 'topic', 'id,label,parent_id', Object.entries(categories).flatMap(([parent_id, group]) =>
    Object.keys(group).map(id => ({ id, parent_id, label: id.replaceAll('-', ' ') }))));
}

function pageQuality(body, ocr) {
  if (!body) return 'missing';
  if (/\ufffd|(?:\(cid:\d+\)){2,}/u.test(body) || (body.length < 30 && !ocr)) return 'suspect';
  return ocr ? 'ocr' : 'text';
}

export function makePage(editionId, pageCount, pdfPage, data) {
  const body = cleanText(data?.body) || null;
  return { edition_id: editionId, page_count: pageCount, pdf_page: pdfPage, body,
    printed_label: data?.label || null, extraction: pageQuality(body, data?.ocr) };
}

export async function addPages(db, pages) {
  await insertRows(db, 'page', 'edition_id,page_count,pdf_page,printed_label,body,extraction', pages);
  const leads = pages.flatMap(page => page.body ? detectors.filter(([, pattern]) => pattern.test(page.body))
    .map(([topic_id]) => ({ edition_id: page.edition_id, pdf_page: page.pdf_page, topic_id, detector: 'keyword-v1' })) : []);
  await insertRows(db, 'extraction_candidate', 'edition_id,pdf_page,topic_id,detector', leads);
}

export async function addDrafts(db, drafts) {
  const revisions = drafts.map(({ scope, evidence, ...revision }) => revision);
  const scopes = drafts.flatMap(draft => draft.scope.map(scope => ({ ...scope,
    principle_id: draft.principle_id, rev: draft.rev, domain: draft.domain, classification: draft.classification })));
  await insertRows(db, 'principle', 'id', drafts.map(draft => ({ id: draft.principle_id })));
  // Reserve and lock the parent principle IDs in a stable order. A retry must match the original
  // revision and its scope exactly, including pending drafts and reviewed rows.
  const ids = [...new Set(drafts.map(draft => draft.principle_id))].sort();
  await db.query(`select id from ${schema}.principle where id = any($1::text[]) order by id for update`, [ids]);
  const pending = [];
  for (const draft of drafts) {
    const digest = hash(JSON.stringify(draft));
    const inserted = await db.query(`insert into ${schema}.revision_identity values ($1,$2,$3)
      on conflict do nothing returning digest`, [draft.principle_id, draft.rev, digest]);
    if (inserted.rows.length) pending.push(draft);
    else {
      const { rows } = await db.query(`select digest from ${schema}.revision_identity
        where principle_id=$1 and rev=$2`, [draft.principle_id, draft.rev]);
      if (rows[0]?.digest !== digest) throw new Error('Draft changed. Allocate a new revision.');
    }
  }
  if (!pending.length) return;
  const open = new Set(pending.map(draft => draft.principle_id + '@' + draft.rev));
  const fresh = row => open.has(row.principle_id + '@' + row.rev);
  await insertRows(db, 'revision', 'principle_id,rev,topic_id,classification,domain,basis,mechanism,expected_effect,tradeoffs,evidence_quality,confidence,action,adjustment,disrupts',
    revisions.filter(fresh).map(revision => ({ disrupts: [], evidence_quality: 'unrated', action: 'observe', ...revision })));
  await insertRows(db, 'applicability', 'principle_id,rev,domain,classification,discipline,race_class,manufacturer_id,model_id,phase,symptom,surface,track_condition,required_facts',
    scopes.filter(fresh).map(scope => ({ required_facts: {}, ...scope })));
  await insertRows(db, 'evidence', 'principle_id,rev,edition_id,pdf_page,anchor_found,locator',
    pending.flatMap(draft => draft.evidence.map(reference => ({ ...reference, principle_id: draft.principle_id, rev: draft.rev }))));
}

// Read and hash the same bytes passed to the extractor. The extractor returns ordered physical PDF pages.
// The optional private store is a trusted service callback and must be idempotent by object key.
export async function ingestPdf(db, { file, filename, title, workId, sourceDomain = 'unknown',
  publisher, publicationYear, editionLabel, authors = [], extract, storePrivate }) {
  const bytes = readFileSync(file);
  if (!bytes.subarray(0, 1024).includes(Buffer.from('%PDF-')) || bytes.length > 64 * 1024 * 1024) {
    throw new Error('Expected a PDF of at most 64 MiB');
  }
  const sha256 = hash(bytes);
  const candidateId = 'pdf-' + sha256;
  const already = await db.query(`select id from ${schema}.edition where sha256=$1`, [sha256]);
  const pages = already.rows.length ? [] : await extract(bytes);
  if (!already.rows.length && (!Array.isArray(pages) || !pages.length || pages.length > 5000)) throw new Error('Invalid PDF page count');
  const storageKey = storePrivate ? 'engineering/' + sha256 + '.pdf' : null;
  if (storePrivate) await storePrivate(storageKey, bytes);
  return db.transaction(async tx => {
    // Serialize exact and near-duplicate intake. Extract outside the lock.
    await tx.exec(`lock table ${schema}.edition in share row exclusive mode`);
    const duplicate = await tx.query(`select id,duplicate_of from ${schema}.edition where sha256=$1`, [sha256]);
    const editionId = duplicate.rows[0]?.id || candidateId;
    if (!duplicate.rows.length) {
      const details = pages.map((page, i) => makePage(editionId, pages.length, i + 1, page));
      const normalized = details.map(page => page.body?.toLowerCase() || '');
      const fingerprint = normalized.join('').length >= 200 ? hash(JSON.stringify(normalized)) : null;
      const sameText = fingerprint ? (await tx.query(`select id from ${schema}.edition
        where text_fingerprint=$1 and duplicate_of is null order by id limit 1`, [fingerprint])).rows[0]?.id : null;
      const resolvedWork = workId || 'work-' + sha256;
      await insertRows(tx, 'work', 'id,title,publisher,publication_year',
        [{ id: resolvedWork, title, publisher, publication_year: publicationYear }]);
      for (const [index, name] of authors.entries()) {
        const id = 'author-' + hash(name);
        await insertRows(tx, 'contributor', 'id,name', [{ id, name }]);
        await insertRows(tx, 'work_contributor', 'work_id,contributor_id,credit_order',
          [{ work_id: resolvedWork, contributor_id: id, credit_order: index + 1 }]);
      }
      await insertRows(tx, 'edition', 'id,work_id,label,sha256,page_count,source_domain,duplicate_of,text_fingerprint', [{
        id: editionId, work_id: resolvedWork, label: editionLabel, sha256, page_count: pages.length,
        source_domain: sourceDomain, duplicate_of: sameText, text_fingerprint: fingerprint,
      }]);
      await addPages(tx, details);
      await insertRows(tx, 'source_issue', 'edition_id,issue,details', [
        ...(sameText ? [{ issue: 'similar-text', details: 'Same normalized page text. Compare edition and diagrams before merging.' }] : []),
        ...(details.some(page => page.extraction === 'missing') ? [{ issue: 'missing-text', details: 'Inspect blank, scanned or diagram-only pages.' }] : []),
        ...(details.some(page => page.extraction === 'suspect') ? [{ issue: 'suspect-extraction', details: 'Check PDF rendering or provide corrected OCR.' }] : []),
      ].map(issue => ({ edition_id: editionId, ...issue })));
    }
    await tx.query(`insert into ${schema}.upload (edition_id,filename,storage_key) values ($1,$2,$3)
      on conflict (edition_id,filename) do update set storage_key=excluded.storage_key
      where upload.storage_key is null and excluded.storage_key is not null`, [editionId, filename, storageKey]);
    return { editionId, sha256, duplicate: duplicate.rows.length > 0 };
  });
}
