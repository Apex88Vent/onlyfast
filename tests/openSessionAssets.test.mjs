import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { retainOpenSessions } from '../scripts/open-session-assets.mjs';
import { retryBuiltImports } from '../scripts/retry-built-imports.mjs';

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'onlyfast-assets-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'assets/main-12345678.js'),'current');
  return dir;
}
const files=['assets/main-12345678.js'];
const seed=[{host:'onlyfast-g230gswym-apex88vents-projects.vercel.app',retired:0}];
const prior={
  '/app':'<script src="/assets/main-old00000.js"></script><link href="/assets/main-aaaa0000.css">',
  '/assets/main-old00000.js':'import("./TrackTraceSessionLink-C5Zy3g0J.js")',
  '/assets/main-aaaa0000.css':'body{}',
  '/assets/TrackTraceSessionLink-C5Zy3g0J.js':'import "./shared-22223333.js"',
  '/assets/shared-22223333.js':'export default 5'
};
function from(data) {
  return async url=>{
    const item=data[new URL(url).pathname];
    return item?new Response(item):new Response(null,{status:404});
  };
}
test('bootstraps nested assets, preserves bytes through multiple builds and expires by retirement',async t=>{
  const dir=await fixture(t),now=Date.now();
  await retainOpenSessions(dir,files,{seed,now,fetcher:from(prior)});
  const index='/assets/open-sessions.json';
  let inventory=JSON.parse(await readFile(dir+index,'utf8'));
  assert.equal(inventory.length,5);
  assert.equal(await readFile(dir+'/assets/shared-22223333.js','utf8'),prior['/assets/shared-22223333.js']);
  for(const days of [1,6,8]){
    const next=await fixture(t);
    await retainOpenSessions(next,files,{now:now+days*86400000,fetcher:from({...prior,[index]:JSON.stringify(inventory)})});
    inventory=JSON.parse(await readFile(next+index,'utf8'));
    assert.equal(inventory.length,days===8?1:5);
  }
});
test('missing or changed bytes and traversal prevent promotion',async t=>{
  const current={file:files[0],retired:0,sha256:createHash('sha256').update('current').digest('hex')};
  for(const file of ['assets/f-87654321.js','assets/../trick.js']){
    const list=[current,{file,retired:0,sha256:createHash('sha256').update('valid').digest('hex')}];
    for(const bytes of [null,'wrong',...(file.includes('..')?['valid']:[])]){
      const data={'/assets/open-sessions.json':JSON.stringify(list),['/'+file]:bytes};
      await assert.rejects(retainOpenSessions(await fixture(t),files,{fetcher:from(data)}),
        file.includes('..')?/match/:bytes?/Bad asset digest/:/Failed/);
    }
  }
});
test('Vite retains the original hashed import target and limits recovery to built files',async t=>{
  const root=await fixture(t);
  await writeFile(join(root,'main.js'),"export const load=()=>import('./screen.js');export const other=url=>import(/* @vite-ignore */ url)");
  await writeFile(join(root,'screen.js'),'export const screen=1');
  const result=await build({root,configFile:false,logLevel:'silent',plugins:[retryBuiltImports()],build:{write:false,rollupOptions:{input:join(root,'main.js'),preserveEntrySignatures:'strict'}}});
  const js=result.output.find(c=>c.isEntry).code;
  const name=result.output.find(c=>c.isDynamicEntry).fileName.split('/').pop();
  assert(js.includes(name+'?onlyfast_recover=1'));
  assert.equal(js.split('onlyfast_recover').length,2);
  assert(!js.includes('location.reload'));
});
