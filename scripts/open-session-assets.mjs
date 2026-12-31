import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const live='https://onlyfast.app';
const index='assets/open-sessions.json';
const week=7*86400000;
const asset=/^assets\/[\w-]+-[\w-]{8}\.(?:js|css)$/;
const hash=data=>createHash('sha256').update(data).digest('hex');
async function parallel(items,fn) {
  const queue=[...items];
  await Promise.all(Array.from({length:8},async()=>{while(queue.length) await fn(queue.pop());}));
}

async function download(fetcher,url,optional=false,headers={}) {
  for(let n=0;;n++){
    try {
      const res=await fetcher(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(optional && res.status===404)return null;
      assert.ok(res.ok,'Failed '+url+' '+res.status);
      const data=Buffer.from(await res.arrayBuffer());
      assert.ok(data.length && data.length<10_000_000 && !/^\s*</.test(data.toString('utf8',0,100)),'Invalid asset '+url);
      return data;
    } catch(error){if(n===2)throw error;}
  }
}

// Bootstrap once from the public releases preceding the first rolling manifest.
// Never take a host, credential or alternate fetch destination from a remote manifest.
async function bootstrap(fetcher,seed,now,oidc,accept) {
  for(const [i,{host,retired}] of seed.entries()){
    if(retired && retired<=now-week)continue;
    assert.match(host,/^onlyfast-[a-z0-9]{9}-apex88vents-projects\.vercel\.app$/);
    const origin=i===0?live:'https://'+host;
    const headers=i && oidc?{'x-vercel-trusted-oidc-idp-token':oidc}:{};
    const html=await fetcher(origin+'/app',{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
    assert.ok(html.ok,'Unavailable production seed '+host+' '+html.status);
    const seen=new Set();
    function references(source){
      for(const [,name] of source.matchAll(/["'](?:\.\/|\/?assets\/)([\w-]+-[\w-]{8}\.(?:js|css))["']/g))seen.add('assets/'+name);
    }
    references(await html.text());
    assert.ok([...seen].some(file=>file.startsWith('assets/main-') && file.endsWith('.js')),'Missing entry '+host);
    const done=new Set();
    while(seen.size>done.size){
      assert.ok(seen.size<=100);
      await parallel([...seen].filter(file=>!done.has(file)),async file=>{
        const data=await download(fetcher,origin+'/'+file,false,headers);
        await accept(file,retired||now,hash(data),data);
        if(file.endsWith('.js'))references(data.toString());
        done.add(file);
      });
    }
  }
}

export async function retainOpenSessions(dist,current,{fetcher=fetch,now=Date.now(),seed,oidc}={}){
  const inventory=new Map();
  for(const file of current){
    if(!asset.test(file))continue;
    inventory.set(file,{file,sha256:hash(await readFile(join(dist,file))),retired:0});
  }
  assert.ok([...inventory.keys()].some(f=>/^assets\/main-.*\.js$/.test(f)));
  async function accept(file,retired,sha256,bytes){
    assert.match(file,asset);
    assert.match(sha256,/^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(retired)&&retired>0);
    if(retired<=now-week)return;
    const present=inventory.get(file);
    if(present){
      assert.equal(present.sha256,sha256,'Asset name collision '+file);
      if(present.retired)present.retired=Math.max(present.retired,retired);
      return;
    }
    const target=join(dist,file);
    let data;
    try{data=await readFile(target);}catch(e){if(e.code!=='ENOENT')throw e;}
    const content=data||bytes||await download(fetcher,live+'/'+file);
    assert.equal(hash(content),sha256,'Bad asset digest '+file);
    if(!data)await writeFile(target,content,{flag:'wx'});
    inventory.set(file,{file,sha256,retired});
  }
  const prior=await download(fetcher,live+'/'+index,true);
  if(prior){
    const list=JSON.parse(prior);
    assert.ok(Array.isArray(list)&&list.length>0&&list.length<5000);
    assert.ok(list.some(x=>x.retired===0 && /^assets\/main-.*\.js$/.test(x.file)));
    await parallel(list,x=>accept(x.file,x.retired===0?now:x.retired,x.sha256));
  }else{
    await bootstrap(fetcher,seed??JSON.parse(await readFile(new URL('./open-session-seed.json',import.meta.url),'utf8')),now,oidc,accept);
  }
  await writeFile(join(dist,index),JSON.stringify([...inventory.values()].sort((a,b)=>a.file.localeCompare(b.file))),{flag:'wx'});
  console.log('Open-session asset inventory:',inventory.size);
}
