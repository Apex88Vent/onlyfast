import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { readArchive, importArchive } from '../archive.mjs';
import { hash } from '../intake.mjs';
import { sandbox } from '../sandbox.mjs';
import { importPhase2, phase2Coverage, preparePhase2, referencesForVerification, reviewQueue, reviewRecord, reviseRecord } from './repository.mjs';
import { recoverOcr, searchRecovery } from './ocr.mjs';

const baselineMarker = '.onlyfast-engineering-sandbox';
const marker = '.onlyfast-engineering-phase2';

function verifyOriginals(python,library,archive,prepared) {
  const sources = [...new Map([...archive.sources].reverse().map(source => [source.sha256,source])).values()]
    .map(source => archive.current.get(source.work)?.sha256 === source.sha256 ? archive.current.get(source.work) : source);
  const references = referencesForVerification(prepared);
  const verifier = fileURLToPath(new URL('../verify-originals.py',import.meta.url));
  const result = spawnSync(python,['-B',verifier,library],{
    input:JSON.stringify({sources,references}),encoding:'utf8',timeout:180_000,windowsHide:true,
  });
  if (result.status !== 0) throw new Error('Original PDF audit failed');
  const report = JSON.parse(result.stdout);
  if (report.counts.verified_page_count !== sources.length) throw new Error('Could not validate the full source inventory');
  return report;
}

async function ensureBaseline(db,archive) {
  const {rows} = await db.query('select principle_id,rev,digest from onlyfast_engineering.revision_identity');
  const saved = new Map(rows.map(row => [row.principle_id+'@'+row.rev,row.digest]));
  for (const draft of [...archive.drafts,...archive.additions]) {
    if (saved.get(draft.principle_id+'@'+draft.rev) !== hash(JSON.stringify(draft))) {
      throw new Error('Phase 1 draft integrity failed at '+draft.principle_id);
    }
  }
}

async function audit(command,archivePath,reviewPath,python,library,baseline,target) {
  if (!archivePath || !reviewPath || !python || !library) throw new Error('Provide archive, review JSON, Python and local PDF library');
  const archive = readArchive(archivePath);
  const review = JSON.parse(readFileSync(reviewPath,'utf8').replace(/^\uFEFF/,''));
  const prepared = preparePhase2(archive,review);
  const originalAudit = verifyOriginals(python,library,archive,prepared);
  let db;
  if (command === 'build') {
    if (!baseline || !target) throw new Error('Provide the closed Phase 1 sandbox and a new private target directory');
    const original = realpathSync(baseline);
    const destination = resolve(realpathSync(resolve(target,'..')),target.split(/[\\/]/).at(-1));
    if (!existsSync(join(original,baselineMarker)) || existsSync(join(original,marker)) ||
        existsSync(destination) || destination.toLowerCase().startsWith(original.toLowerCase()+'\\') ||
        destination.toLowerCase().startsWith(original.toLowerCase()+'/')) {
      throw new Error('Expected a Phase 1 sandbox and an unused directory outside it');
    }
    cpSync(original,destination,{recursive:true,force:false,errorOnExist:true});
    db = new PGlite(destination);
    target = destination;
  } else {
    db = await sandbox();
  }
  try {
    if (command === 'audit') await importArchive(db,archive);
    await ensureBaseline(db,archive);
    await importPhase2(db,prepared,originalAudit);
    if (command === 'audit') await importPhase2(db,prepared,originalAudit);
    await ensureBaseline(db,archive);
    const coverage = await phase2Coverage(db);
    if (command === 'build') writeFileSync(join(target,marker),'Private OnlyFast Engineering Phase 2\n',{flag:'wx'});
    console.log(JSON.stringify({originalAudit,...coverage},null,2));
  } finally { await db.close(); }
}

async function main([command,path,...args]) {
  if (['audit','build'].includes(command)) return audit(command,path,...args);
  if (!path || !existsSync(join(path,marker))) throw new Error('Expected a private Phase 2 sandbox directory');
  const db = new PGlite(path);
  try {
    let result;
    if (command === 'coverage') result = await phase2Coverage(db);
    else if (command === 'queue') result = await reviewQueue(db,args[0] ? JSON.parse(args[0]) : {});
    else if (command === 'inspect' && args[0]) result = await reviewRecord(db,args[0],{passages:args[1] === '--private-passages'});
    else if (command === 'revise' && args[0]) {
      const {draft,detail} = JSON.parse(readFileSync(args[0],'utf8'));
      result = {rev:await reviseRecord(db,draft,detail)};
    } else if (command === 'recover-ocr' && args[0] && args[1]) {
      result = await recoverOcr(db,JSON.parse(readFileSync(args[0],'utf8').replace(/^\uFEFF/,'')),args[1]);
    } else if (command === 'search-ocr') result = await searchRecovery(db,args[0]);
    else throw new Error('Use coverage, queue, inspect, revise, recover-ocr, or search-ocr');
    console.log(JSON.stringify(result,(_,value) => typeof value === 'bigint' ? String(value) : value,2));
  } finally { await db.close(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main(process.argv.slice(2));
