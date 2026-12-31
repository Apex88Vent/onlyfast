import {mapRevenueCat2027WithAppleOffer as map} from '../supabase/functions/_shared/subscription-catalog-2027.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
test('Production Play orders and verified Apple free offers',async()=>{
const now=Date.parse('2026-12-31T01:36:00Z');
const date=(days:number)=>new Date(now-20000+days*86400000).toISOString();
const play='onlyfast2027promonthly',apple='app.onlyfast.2027.pro_monthly';
async function check(raw={},ios=false,offer=false,orig='11111111-1111-4111-8111-111111111111'){
const key=ios?apple:play, plan=ios?'':'monthly',store=ios?'app_store':'play_store';
const row={enabled:true,environment:'production',provider:'revenuecat',app_id:ios?'app82192c9834':'appd348665a60',store,product_id:ios?apple:play+':monthly',base_plan:plan,entitlement:'OnlyFast Pro',duration_verified:true,tier:'pro',interval:'month',intro_days:14};
const b={request_date_ms:now,subscriber:{original_app_user_id:orig,entitlements:{'OnlyFast Pro':{product_identifier:key,product_plan_identifier:plan}},subscriptions:{[key]:{store,is_sandbox:false,product_plan_identifier:plan,period_type:'trial',purchase_date:date(0),expires_date:date(ios?31:14-3/86400),store_transaction_id:ios?'1234':'GPA.1234-1234-1234-12345',...raw}}}};
return (await map(b,[row as any],now,null,'production',async()=>offer)).subscriptions[0]}
assert.equal((await check()).status,'trialing');
assert.equal((await check({expires_date:date(30)})).status,'trialing');
assert.equal((await check({period_type:'normal',store_transaction_id:'GPA.1234-1234-1234-12345..0'})).status,'active');
for(const bad of [{is_sandbox:true},{ownership_type:'FAMILY_SHARED'},{store_transaction_id:null},{store_transaction_id:'bad'},{is_family_share:true},{expires_date:date(16)},{product_plan_identifier:'other'}]) await assert.rejects(check(bad));
await assert.rejects(check({},false,false,'$RCAnonymousID:123'));
await assert.rejects(check({},true,true));
await assert.rejects(check({ownership_type:'PURCHASED'},true,false));
const a=await check({ownership_type:'PURCHASED'},true,true);
assert.equal(a.status,'trialing');assert.equal(a.trial_ends_at,date(31));
assert.equal((await check({ownership_type:'PURCHASED',period_type:'normal'},true)).status,'active');

});