import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeBilling2027Handler, PRODUCTION_BILLING_URL } from '../supabase/functions/_shared/billing2027-production.ts';

const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const anon = '$RCAnonymousID:' + 'a'.repeat(32);
const product = {id:'pro',enabled:true,environment:'production',app_id:'appd348665a60',store:'play_store',provider:'revenuecat',
  product_id:'onlyfast2027proannual:annual',base_plan:'annual',entitlement:'OnlyFast Pro',tier:'pro',interval:'year',duration_verified:true,intro_days:14,legacy:false};
const env = (key:string) => key === 'SUPABASE_URL' ? PRODUCTION_BILLING_URL :
  key === 'BILLING_2027_ENVIRONMENT' ? 'production' : key === 'BILLING2027_PRODUCTION_INGESTION_ENABLED' ? 'true' : 'test-only';
async function request(action:'sync'|'revenuecat-webhook',original:string,paid:boolean,changes = {},confirmed=false,ios=false) {
  const row=ios?{...product,app_id:'app82192c9834',store:'app_store',product_id:'app.onlyfast.2027.pro_annual',base_plan:''}:product;
  const now = Date.now(), sku=row.product_id;
  const raw = {store:row.store,is_sandbox:false,period_type:'trial',ownership_type:'PURCHASED',store_transaction_id:'GPA.test',
    purchase_date:new Date(now-1000).toISOString(),expires_date:new Date(now-1000+14*86400000).toISOString()};
  const subscriber = {original_app_user_id: original,subscriptions:paid?{[sku]:raw}:{},
    entitlements:paid?{'OnlyFast Pro':{product_identifier:sku}}:{}};
  const event = {id:'event',type:'INITIAL_PURCHASE',environment:'PRODUCTION',event_timestamp_ms:now,
    app_user_id:uid,original_app_user_id:original,aliases:[uid,original],app_id:row.app_id,store:ios?'APP_STORE':'PLAY_STORE',
    product_id:sku,transaction_id:'GPA.test',original_transaction_id:'GPA.original',...changes};
  const applied:any[] = [];
  const user = async()=>({data:{user:{id:uid}}});
  const client = ()=>({auth:{getUser:user,admin:{getUserById:user}},rpc:async (name:string,args:any)=>{
    if(name==='billing2027_registry')return {data:[row]};
    if(name==='get_onlyfast_2027_billing_status')return {data:{user_id:uid,provider:confirmed?'revenuecat':null,tier:confirmed?'pro':'unsubscribed'}};
    if(name==='billing2027_apply_snapshot'){applied.push(args);return {data:'applied'};}
    throw Error(name);
  }});
  const handler=nativeBilling2027Handler(action,env,client as any,async()=>Response.json({subscriber,request_date_ms:now}));
  const reply=await handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:action==='sync'?'Bearer test':'test-only'},body:JSON.stringify({api_version:'1.0',event})}));
  return {code:reply.status,body:await reply.json(),applied};
}
test('first checkout accepts an empty anonymous origin without writing access',async()=>{
  const r=await request('sync',anon,false);
  assert.equal(r.code,200);assert.equal(r.body.subscription.tier,'unsubscribed');assert.equal(r.applied.length,0);
  assert.equal((await request('sync',uid,false)).code,200);
});
test('sync cannot import an unverified purchase or a different account',async()=>{
  for(const id of [other,'bad','$RCAnonymousID:bad'])assert.equal((await request('sync',id,false)).code,409);
  const r=await request('sync',anon,true);assert.equal(r.code,409);assert.equal(r.applied.length,0);
  assert.equal((await request('sync',anon,true,{},true)).body.subscription.tier,'pro');
});
test('matching production event can bind a Play annual trial to one identified user',async()=>{
  const r=await request('revenuecat-webhook',anon,true);
  assert.equal(r.code,200);assert.equal(r.applied.length,1);assert.equal(r.applied[0].p_uid,uid);
  assert.equal(r.applied[0].p_snapshot.subscriptions[0].status,'trialing');
  assert.equal(r.applied[0].p_snapshot.subscriptions[0].lineage_id,'GPA.original');
});
test('conflicting identity, transaction, family, transfer or stale evidence cannot grant',async()=>{
  for(const changes of [{aliases:[uid,anon,other]},{app_user_id:other},{original_app_user_id:other},{transaction_id:'wrong'},
    {type:'TRANSFER'},{is_family_share:true},{environment:'SANDBOX'},{original_transaction_id:null}]) {
    const r=await request('revenuecat-webhook',anon,true,changes);assert.ok(r.code>=400);assert.equal(r.applied.length,0);
  }
});

test('Apple annual trial is bound only by the matching production event',async()=>{
  const r=await request('revenuecat-webhook',anon,true,{},false,true);
  assert.equal(r.code,200);assert.equal(r.applied.length,1);
  assert.equal(r.applied[0].p_snapshot.subscriptions[0].status,'trialing');
});
