import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCOUNT_BETA_TARGET, accountBetaIdentityPreflight } from '../supabase/testing-2027/account-beta/identity.ts';
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const origin = 'https://onlyfast-owner-beta.vercel.app';
const settings: Record<string,string> = { VERCEL_ENV:'preview', VERCEL_GIT_COMMIT_REF:ACCOUNT_BETA_TARGET.branch, ONLYFAST_BETA_PROJECT_ID:ACCOUNT_BETA_TARGET.project, ONLYFAST_BETA_TEAM_ID:ACCOUNT_BETA_TARGET.team, ONLYFAST_BETA_TESTING_URL:ACCOUNT_BETA_TARGET.testing, ONLYFAST_BETA_OWNER_UUID:owner, ONLYFAST_BETA_PRODUCTION_PUBLISHABLE_KEY:'sb_publishable_fixture', ONLYFAST_BETA_ORIGIN:origin };
const request = (headers: Record<string,string> = {}, method='POST', query='') => new Request(origin+'/api/beta-status'+query,{method,headers:{Origin:origin,Authorization:'Bearer fixture.production.signature',...headers}});
const env = (changes: Record<string,string> = {}) => (name:string) => ({...settings,...changes})[name];
const unused:typeof fetch = async () => { throw Error('Unexpected network IO'); };
test('account beta refuses absent owner, non-preview, wrong project/team/branch and wrong testing target before IO',async()=>{
  for(const changes of [{ONLYFAST_BETA_OWNER_UUID:''},{VERCEL_ENV:'production'},{ONLYFAST_BETA_PROJECT_ID:'other'},{ONLYFAST_BETA_TEAM_ID:'other'},{VERCEL_GIT_COMMIT_REF:'main'},{ONLYFAST_BETA_TESTING_URL:ACCOUNT_BETA_TARGET.production}]) {
    const r=await accountBetaIdentityPreflight(request(),env(changes),unused);assert.equal(r.status,503);assert.equal((await r.json()).ready,false);
  }
});
test('account beta rejects origin tricks, missing bearer, query credentials and GET without network IO',async()=>{
  for(const [req,status] of [[request({Origin:'https://onlyfast.app'}),403],[request({Authorization:''}),401],[request({},'GET'),405],[request({},'POST','?token=secret'),400]] as const) assert.equal((await accountBetaIdentityPreflight(req,env(),unused)).status,status);
  assert.equal((await accountBetaIdentityPreflight(request(),env({ONLYFAST_BETA_ORIGIN:origin+'.evil.test'}),unused)).status,503);
});
test('account beta independently fetches production Auth with the original JWT and never sends it to testing',async()=>{
  const calls:string[]=[];
  const fetcher:typeof fetch=async(input,init)=>{calls.push(String(input));assert.equal(init?.method,'GET');assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer fixture.production.signature');assert.equal(init?.redirect,'error');return Response.json({id:owner,email:'not-an-authorization-factor@example.invalid'});};
  const r=await accountBetaIdentityPreflight(request(),env(),fetcher);assert.equal(r.status,409);
  assert.deepEqual(await r.json(),{ready:false,code:'TESTING_IDENTITY_EXCHANGE_NOT_INSTALLED',production_user_id:owner});
  assert.deepEqual(calls,[ACCOUNT_BETA_TARGET.production+'/auth/v1/user']);assert.equal(r.headers.get('Cache-Control'),'no-store, private');
});
test('another authenticated user cannot acquire access using a supplied owner ID or email',async()=>{
  const req=new Request(origin+'/api/beta-status',{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture.foreign.signature'},body:JSON.stringify({user_id:owner,email:'owner@example.invalid',tier:'factory'})});
  const fetcher:typeof fetch=async()=>Response.json({id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',email:'owner@example.invalid'});
  const r=await accountBetaIdentityPreflight(req,env(),fetcher);assert.equal(r.status,403);assert.deepEqual(await r.json(),{ready:false,code:'ACCOUNT_NOT_ALLOWLISTED'});
});
test('expired, forged and testing-project JWTs are rejected when production Auth rejects them',async()=>{
  for(const token of ['expired','forged','testing']) {const fetcher:typeof fetch=async()=>new Response(null,{status:401});const r=await accountBetaIdentityPreflight(request({Authorization:`Bearer fixture.${token}.signature`}),env(),fetcher);assert.equal(r.status,401);assert.equal((await r.json()).ready,false);}
});
test('verification outage and untrusted provider errors never expose secrets or grant a fallback identity',async()=>{
  const secret='upstream-secret-must-not-appear';
  for(const fetcher of [async()=>{throw Error(secret)},async()=>new Response(secret,{status:500}),async()=>new Response('invalid-json')]) {
    const r=await accountBetaIdentityPreflight(request(),env(),fetcher);assert.equal(r.status,503);assert(!(await r.text()).includes(secret));
  }
});
