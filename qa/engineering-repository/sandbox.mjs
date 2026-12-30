import { PGlite } from '@electric-sql/pglite';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importArchive, readArchive, report } from './archive.mjs';
import { ingestPdf, initializeCatalog } from './intake.mjs';

export async function sandbox(directory) {
  const db = new PGlite(directory);
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function pdfExtractor(python, ocrDirectory) {
  return bytes => {
    const args = ['-B', fileURLToPath(new URL('read-pdf.py', import.meta.url))];
    if (ocrDirectory) args.push(ocrDirectory);
    const result = spawnSync(python,args,{ input:bytes, encoding:'utf8', maxBuffer:64*1024*1024, timeout:60_000, windowsHide:true });
    if (result.status !== 0) throw new Error('PDF extraction failed (' + (result.error?.code || result.status) + ')');
    return JSON.parse(result.stdout);
  };
}

async function main([command, path, ...args]) {
  if (command === 'originals' && path && args.length === 2) {
    const [python, library] = args;
    const archive = readArchive(path);
    const sources = [...new Map([...archive.current.values(), ...archive.sources].reverse()
      .map(source => [source.sha256,source])).values()];
    const references = [...archive.drafts,...archive.additions].flatMap(draft => draft.evidence.map(ref => ({
      sha256: ref.edition_id.slice(4), page: ref.pdf_page, anchor: ref.locator, id: draft.principle_id,
    })));
    const result = spawnSync(python,['-B',fileURLToPath(new URL('verify-originals.py',import.meta.url)),library],
      { input:JSON.stringify({ sources,references }), encoding:'utf8', timeout:180_000, windowsHide:true });
    if (result.status !== 0) throw new Error('Original PDF audit failed (' + (result.error?.code || result.status) + ')');
    console.log(JSON.stringify(JSON.parse(result.stdout),null,2));
    return;
  }
  if (path && ['coverage','search','import-pdf'].includes(command)) {
    if (!existsSync(join(path,'.onlyfast-engineering-sandbox'))) throw new Error('Expected an initialized private sandbox directory');
    const db = new PGlite(path);
    try {
      if (command === 'coverage') console.log(JSON.stringify(await report(db),null,2));
      else if (command === 'search') {
        if (!args[0]?.trim()) throw new Error('A search phrase is required');
        const result = await db.query(`with terms as (select websearch_to_tsquery('english',left($1,240)) query)
          select w.title,p.pdf_page,p.printed_label,p.extraction from onlyfast_engineering.page p
          join onlyfast_engineering.edition e on e.id=p.edition_id
          join onlyfast_engineering.work w on w.id=e.work_id cross join terms
          where p.search_doc @@ terms.query
          order by ts_rank(p.search_doc,terms.query) desc,w.title,p.pdf_page limit 20`, [args[0]]);
        console.log(JSON.stringify(result.rows,null,2));
      } else {
        const [file,python,title,ocrDirectory] = args;
        if (!file || !python || !title) throw new Error('PDF file, Python executable and verified title required');
        const result = await ingestPdf(db,{ file,filename:basename(file),title,extract:pdfExtractor(python,ocrDirectory) });
        console.log(JSON.stringify({ intake:result, repository: await report(db) },null,2));
      }
    } finally { await db.close(); }
    return;
  }
  if (!path || !['audit','build','pdf'].includes(command)) throw new Error(
    'Use audit <archive root>, build <archive root> <new private directory>, originals <archive root> <python> <local PDF library>, ' +
    'coverage <private directory>, search <private directory> <query>, import-pdf <private directory> <file> <python> <title> [OCR folder], ' +
    'or pdf <file> <python> <title> [OCR folder]'
  );
  const archive = command === 'pdf' ? null : readArchive(path);
  const directory = command === 'build' ? args[0] : undefined;
  if (command === 'build' && !directory) throw new Error('A new private directory is required');
  if (directory) mkdirSync(directory, { mode: 0o700 });
  const db = await sandbox(directory);
  try {
    if (archive) {
      await importArchive(db,archive);
      if (command === 'audit') await importArchive(db,archive); // Confirm safe replay of supplied batch.
      if (directory) writeFileSync(join(directory,'.onlyfast-engineering-sandbox'),'Phase 1 private PostgreSQL sandbox\n',{ flag:'wx' });
      console.log(JSON.stringify({ inventory: archive.stats, repository: await report(db) },null,2));
    } else {
      const [python,title,ocrDirectory] = args;
      if (!python || !title) throw new Error('Python executable and verified title required');
      await initializeCatalog(db);
      const result = await ingestPdf(db,{ file:path,filename:basename(path),title,extract:pdfExtractor(python,ocrDirectory) });
      console.log(JSON.stringify({ intake:result, repository: await report(db) },null,2));
    }
  } finally { await db.close(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main(process.argv.slice(2));
