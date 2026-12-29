// The live Tulsa release verifies /app, /index.html and the original assets.
// Keep that shell for every application route while the homepage uses the
// new build of the same AppEntry (including native and session checks).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function retainTulsaApp(dist, manifest, fetchFile = fetch) {
  const { candidate, files } = manifest;
  const entry = files.find(item => item.file === 'index.html');
  assert.ok(entry && files.some(item => item.file === candidate.entry), 'Missing Tulsa app inventory');
  const root = path.join(dist, 'index.html');
  const newHtml = await readFile(root, 'utf8');
  const newEntry = newHtml.match(/src="\/(assets\/main-[\w-]+\.js)"/)?.[1];
  assert.ok(newEntry && newEntry !== candidate.entry, 'Expected a separate public homepage build');
  const newJs = await readFile(path.join(dist, newEntry), 'utf8');
  assert.ok(newJs.includes('QcoWkmoIisI') && newJs.includes('OnlyFast Caution'), 'Tulsa homepage missing');

  async function retain({ file, bytes, sha256 }) {
    const target = path.join(dist, file === 'index.html' ? 'tulsa-archive.html' : file);
    let data;
    try {
      data = await readFile(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      assert.match(file, /^(index\.html|assets\/[\w.-]+\.(js|css))$/);
      const archived = file === 'index.html' ? 'tulsa-archive.html' : file;
      let response = await fetchFile('https://onlyfast.app/' + archived, {
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
      });
      if (file === 'index.html') {
        // The first transition has no archived shell yet. A catch-all rewrite
        // can return the current HTML, so check the digest before falling back.
        const prior = response.ok && Buffer.from(await response.clone().arrayBuffer());
        if (!prior || createHash('sha256').update(prior).digest('hex') !== sha256) {
          response = await fetchFile('https://onlyfast.app/index.html', {
            redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
          });
        }
      }
      assert.ok(response.ok, 'Could not retain ' + file);
      data = Buffer.from(await response.arrayBuffer());
      assert.equal(createHash('sha256').update(data).digest('hex'), sha256, 'Unexpected live file ' + file);
      await writeFile(target, data, { flag: 'wx' });
    }
    assert.equal(data.length, bytes, file);
    assert.equal(createHash('sha256').update(data).digest('hex'), sha256, file);
    if (file === 'index.html') assert.ok(data.includes('/' + candidate.entry));
    if (file === candidate.entry) assert.ok(data.includes(candidate.expectedCommit));
  }
  for (let i = 0; i < files.length; i += 5) {
    await Promise.all(files.slice(i, i + 5).map(retain));
  }
  // An index at the filesystem root would take precedence over Vercel rewrites.
  await rename(root, path.join(dist, 'public-home.html'));
  // Keep every previous hashed asset for open sessions. Serve the newly
  // verified build for fresh app loads so the account menu matches the site.
  assert.ok(newJs.includes('of_is_owner') && newJs.includes('/owner-analytics'), 'Owner route missing');
  await writeFile(path.join(dist, 'app-shell.html'), newHtml);
  console.log('Verified and retained all ' + files.length + ' Tulsa application files.');
}
