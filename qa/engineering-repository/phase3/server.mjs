import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative } from 'node:path';
import { hash } from '../intake.mjs';
import { authenticate, casesFor, catalog, exportBlind, inspectCase, saveReview, sourceDetails } from './store.mjs';
import { rubric } from './validate.mjs';

const cookieName='of_phase3_session';
const assets=new Map([
  ['/',[new URL('web/index.html',import.meta.url),'text/html; charset=utf-8']],
  ['/style.css',[new URL('web/style.css',import.meta.url),'text/css; charset=utf-8']],
  ['/review.js',[new URL('web/review.js',import.meta.url),'text/javascript; charset=utf-8']],
  ['/onlyfast-logo.png',[new URL('../../../public/onlyfast-logo.png',import.meta.url),'image/png']],
]);
const defaults={
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
function send(res,status,type,data,headers={}){
  res.writeHead(status,{...defaults,'Content-Type':type,...headers});
  res.end(data);
}
const json=(res,status,data,headers)=>send(res,status,'application/json; charset=utf-8',
  JSON.stringify(data,(_,value)=>typeof value==='bigint'?String(value):value),headers);
function sessionCookie(token,maxAge){
  return `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
async function requestJson(req){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new Error('Use JSON');
  let length=0;
  const chunks=[];
  for await(const chunk of req){
    length+=chunk.length;
    if(length>32*1024)throw new Error('Review payload too large');
    chunks.push(chunk);
  }
  const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('Review payload must be an object');
  return result;
}
async function openPdf(root,row){
  if(!root||basename(row.filename)!==row.filename||!row.filename.toLowerCase().endsWith('.pdf'))return null;
  const origin=await realpath(root);
  const files=await readdir(origin,{recursive:true,withFileTypes:true});
  const matching=files.filter(file=>file.isFile()&&file.name===row.filename);
  // Canonical name is preferred. A renamed local copy is accepted only if the bytes match.
  const candidates=[...matching,...files.filter(file=>file.isFile()&&file.name.toLowerCase().endsWith('.pdf')&&!matching.includes(file))];
  for(const file of candidates){
    const resolved=await realpath(join(file.parentPath,file.name));
    const suffix=relative(origin,resolved);
    if(isAbsolute(suffix)||suffix.startsWith('..')||!suffix)continue;
    const size=(await stat(resolved)).size;
    if(size>100*1024*1024)continue;
    const bytes=await readFile(resolved);
    if(bytes.subarray(0,1024).includes(Buffer.from('%PDF-'))&&hash(bytes)===row.sha256)return bytes;
  }
  return null;
}

export function reviewServer(db,{library}={}){
  const sessions=new Map();
  let failedLogins=[];
  const maxAge=8*60*60;
  return createServer({requestTimeout:15000,maxHeaderSize:12000},async(req,res)=>{
    const address=res.socket?.localPort;
    const host='127.0.0.1:'+address;
    const origin='http://'+host;
    if(req.headers.host!==host)return json(res,403,{error:'Open the dashboard on its local loopback address'});
    if(req.method!=='GET'&&req.headers.origin!==origin)return json(res,403,{error:'Invalid request origin'});
    const url=new URL(req.url,origin);
    if(url.origin!==origin)return json(res,403,{error:'Invalid request address'});
    try {
      const asset=assets.get(url.pathname);
      if(req.method==='GET'&&asset)return send(res,200,asset[1],await readFile(asset[0]));
      if(req.method==='POST'&&url.pathname==='/api/login'){
        const now=Date.now();
        failedLogins=failedLogins.filter(time=>time>now-60_000);
        if(failedLogins.length>=8)return json(res,429,{error:'Try again in a minute.'});
        failedLogins.push(now);
        const form=await requestJson(req);
        const viewer=await authenticate(db,form.username,form.password);
        if(!viewer)return json(res,401,{error:'Credentials were not accepted'});
        failedLogins.pop();
        for(const [key,value] of sessions)if(value.expires<=now)sessions.delete(key);
        const token=randomBytes(32).toString('base64url');
        sessions.set(token,{viewer,expires:now+maxAge*1000});
        return json(res,200,{...viewer,rubric},{'Set-Cookie':sessionCookie(token,maxAge)});
      }
      const token=(req.headers.cookie||'').split(/;\s*/).find(value=>value.startsWith(cookieName+'='))?.slice(cookieName.length+1);
      const auth=sessions.get(token);
      if(!auth||auth.expires<=Date.now()){
        if(token)sessions.delete(token);
        return json(res,401,{error:'Sign in to the private review workspace'});
      }
      const reviewer=auth.viewer;
      if(req.method==='POST'&&url.pathname==='/api/logout'){
        sessions.delete(token);
        return json(res,200,{ok:true},{'Set-Cookie':sessionCookie('',0)});
      }
      if(req.method==='GET'&&url.pathname==='/api/session')return json(res,200,{...reviewer,rubric});
      if(req.method==='GET'&&url.pathname==='/api/catalog')return json(res,200,await catalog(db,reviewer));
      if(req.method==='GET'&&url.pathname==='/api/cases')return json(res,200,await casesFor(db,reviewer,{
        discipline:url.searchParams.get('discipline'),raceClass:url.searchParams.get('class'),filter:url.searchParams.get('filter')||'all',
      }));
      if(req.method==='GET'&&url.pathname==='/api/case'){
        const value=await inspectCase(db,reviewer,url.searchParams.get('id'));
        return value?json(res,200,value):json(res,404,{error:'Scenario unavailable'});
      }
      if(req.method==='POST'&&url.pathname==='/api/reviews')return json(res,201,await saveReview(db,reviewer,await requestJson(req)));
      if(req.method==='GET'&&url.pathname==='/api/export')return json(res,200,await exportBlind(db,reviewer),{
        'Content-Disposition':'attachment; filename="onlyfast-review-'+reviewer.id+'.json"',
      });
      if(req.method==='GET'&&url.pathname==='/api/source'){
        const source=await sourceDetails(db,url.searchParams.get('id')||'');
        const bytes=source&&await openPdf(library,source);
        if(!bytes)return json(res,404,{error:'The authorized local PDF is unavailable'});
        return send(res,200,'application/pdf',bytes,{'Content-Disposition':'inline; filename="onlyfast-source.pdf"'});
      }
      return json(res,404,{error:'Route unavailable'});
    }catch(error){
      const known=/^(?:Unknown review filter|Review changed|Use JSON|Review payload|Invalid review|Invalid correction|This comparison|A critical|Inapplicable|Rate each|Unexpected score)/.test(error.message);
      return json(res,known?400:500,{error:known?error.message:'The local review operation failed'});
    }
  });
}
