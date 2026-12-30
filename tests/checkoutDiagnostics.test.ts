import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function harness(enabled:boolean,release=true) {
  const calls:any[]=[];
  const jobs:Array<()=>void>=[];
  let granted=true;
  const modules:Record<string,unknown>={
    './analytics':{analyticsEnabledInBuild:()=>enabled,getAnalyticsConsent:()=>granted?'granted':'denied'},
    './nativeEnvironment':{nativePlatform:()=> 'android'},
    './supabase':{supabase:{rpc:async (name:string,params:unknown)=>{calls.push({name,params});throw Error('network failure');}}},
  };
  const src=readFileSync(new URL('../src/lib/checkoutDiagnostics.ts',import.meta.url),'utf8')
    .replaceAll('import.meta.env.ONLYFAST_2027_RELEASE',String(release));
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const out={} as typeof import('../src/lib/checkoutDiagnostics.ts');
  new Function('require','exports','setTimeout','navigator',js)((name:string)=>modules[name],out,(job:()=>void)=>jobs.push(job),{});
  return {...out,calls,withdraw:()=>{granted=false;},flush:()=>{for(const job of jobs.splice(0))job();}};
}
test('disabled analytics only sends coarse technical fault counters',()=>{
  const h=harness(false);
  h.plansEvent('private','view');
  h.plansEvent('private','select','$rc_annual');
  for(const result of [{verified:false},{verified:false,pending:true},{verified:true}]) {
    const c=h.observeCheckout('private','$rc_monthly')!;
    c.observe('paywall-request'); c.returned(result);
  }
  const a=h.observeCheckout('private','$rc_annual')!;
  a.observe('offering-request');a.failed(Error('someone@example.com receipt details'));a.failed(Error('duplicate'));
  assert.equal(h.calls.length,0);
  h.flush();
  assert.deepEqual(h.calls,[{name:'of_checkout_fault',params:{category:'catalog_error',device:'android'}}]);
});
test('opt-in stages share one attempt and withdrawal suppresses queued actions',()=>{
  const h=harness(true);
  const a=h.observeCheckout('uid','$rc_annual')!;
  a.observe('paywall-request');a.observe('paywall-result');a.returned({verified:false});
  h.flush();
  assert.deepEqual(h.calls.map(x=>x.params.event_stage),['attempt','sent','cancelled']);
  assert.equal(new Set(h.calls.map(x=>x.params.attempt_id)).size,1);
  assert(h.calls.every(x=>x.params.package_key==='pro_year'));
  h.plansEvent('uid','select','$rc_annual');h.withdraw();h.flush();
  assert.equal(h.calls.length,3);
});
test('technical stages are distinct, pending is not a failed charge, preview cannot send',()=>{
  for(const release of [true,false]) {
    const h=harness(false,release);
    const run=()=>h.observeCheckout('uid','$rc_monthly');
    run()?.failed(Error('not available'));
    h.plansEvent('uid','plans_error');
    const c=run();c?.observe('paywall-request');c?.failed(Error('decline'));
    run()?.failed(Error('The store did not respond. Try later'));
    const p=run();p?.observe('verification-error');p?.returned({verified:false,pending:true});
    h.flush();
    assert.deepEqual(h.calls.map(x=>x.params.category),release?['preflight_error','plans_error','store_error','timeout','verification_error']:[]);
  }
});
