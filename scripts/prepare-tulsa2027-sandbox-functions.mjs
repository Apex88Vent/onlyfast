import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import ts from 'typescript';

const supabase = new URL('../supabase/', import.meta.url);
const functionRoot = new URL('functions/', supabase);
const output = new URL('../tmp/tulsa2027-sandbox-functions.plan.json', import.meta.url);
const config = (await readFile(new URL('config.toml', supabase), 'utf8')).replace(/\r\n/g, '\n');
const functions = [];

for (const name of ['billing-2027-sync', 'billing-2027-revenuecat-webhook', 'billing-2027-reconcile']) {
  const section = config.split(`[functions.${name}]\n`)[1]?.split('\n[')[0];
  assert.match(section ?? '', /^verify_jwt\s*=\s*false\s*$/m, `Verify the handler authentication setting for ${name}`);
  const entrypoint = `${name}/index.ts`;
  const files = new Map();
  const pending = [entrypoint];
  while (pending.length) {
    const path = pending.pop();
    if (files.has(path)) continue;
    assert(/^(?:_shared|billing-2027-[a-z-]+)\/[\w.-]+\.ts$/.test(path), `Invalid bundle file ${path}`);
    const content = (await readFile(new URL(path, functionRoot), 'utf8')).replace(/\r\n/g, '\n');
    files.set(path, content);
    for (const { fileName } of ts.preProcessFile(content, true).importedFiles) {
      if (fileName.startsWith('.')) pending.push(posix.join(posix.dirname(path), fileName));
    }
  }

  assert.match(files.get(entrypoint), /purchase\s*=>\s*verifyAppleOffer\(/, `${name} must supply the Apple offer verifier`);
  assert(files.has('_shared/billing2027-apple-offer.ts'), `${name} must bundle the Apple offer rules`);
  functions.push({
    name,
    entrypoint_path: entrypoint,
    verify_jwt: false,
    files: [...files.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([name, content]) => ({
      name,
      content,
      sha256: createHash('sha256').update(content).digest('hex'),
    })),
  });
}

await mkdir(new URL('.', output), { recursive: true });
await writeFile(output, JSON.stringify({ project_ref: 'mfzajhnfonrfuiwxgvhe', functions }, null, 2) + '\n');
console.log('Prepared tmp/tulsa2027-sandbox-functions.plan.json for isolated Supabase project mfzajhnfonrfuiwxgvhe.');
