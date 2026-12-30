import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
const read=(name)=>readFileSync(new URL('../supabase/functions/web-checkout-2027/'+name+'.ts',import.meta.url),'utf8');
const common=read('web');
const priceId=common.match(/"(price_[A-Za-z0-9]+)": \{\s+"amount": 799/)[1];
const src=common.replaceAll('export ','')+'\n'+read('index').replace(/^import .*$/gm,'');
const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
test('authenticated hosted checkout and webhook share a server-bound identity',async()=>{
 let handler,applied,bind,submitted;
 const db={auth:{getUser:async()=>({data:{user:{id:'user',email:'test@example.org',email_confirmed_at:'now'}}})},rpc:async(op,arg)=>{
   if(op==='web2027_apply'){applied=arg.payload;return {data:'applied'};}
   if(arg.op==='current')return {data:{}};
   if(arg.op==='bind')bind=arg.args;
   if(arg.op==='start')return {data:{enabled:true,attempt:'A',price:priceId,days:30}};
   return {data:{}};
 }};
 const price={id:priceId,unit_amount:799,recurring:{interval:'month',interval_count:1},currency:'usd',active:true,livemode:true};
 const sub={id:'sub_ABC',metadata:{onlyfast_web2027:'A'},items:{data:[{quantity:1,price}]},livemode:true,status:'trialing',start_date:1798670000,current_period_end:1801262000,trial_end:1801262000,customer:'cus_123'};
 const fetch=async(url,opts)=>{
   if(url.includes('prices/'))return Response.json(price);
   if(url.includes('subscriptions/'))return Response.json(sub);
   assert.equal(opts.headers['Idempotency-Key'],'web2027-A');
   submitted=Object.fromEntries(opts.body);
   return Response.json({livemode:true,id:'cs_A',client_reference_id:'user',url:'https://checkout.stripe.com/test'});
 };
 const hook=new Function('Deno','fetch','createClient',js+';return handleWebEvent')({env:{get:()=>''},serve:h=>{handler=h}},fetch,()=>db);
 const call=(user,ua,token)=>handler(new Request('https://example.org',{method:'POST',headers:{origin:'https://onlyfast.app','user-agent':ua,authorization:token?'Bearer test':''},body:JSON.stringify({user,op:'start',plan:'$rc_monthly',days:30,code:'TULSA2027'})}));
 assert.equal((await call('user','Chrome',false)).status,401);
 assert.equal((await call('user','MedianIOS',true)).status,403);
 assert.equal((await call('other','Chrome',true)).status,403);
 assert.equal(submitted,undefined);
 assert.equal((await call('user','Chrome',true)).status,200);
 assert.equal(submitted['subscription_data[trial_period_days]'],'30');
 assert.equal(submitted['subscription_data[metadata][onlyfast_web2027]'],'A');
 assert.deepEqual(bind,{attempt:'A',session:'cs_A'});
 assert.equal(applied,undefined);
 const event=(object)=>({id:'evt_ABC',livemode:true,data:{object}});
 assert.equal(await hook(db,event({object:'subscription',metadata:{}})),false);
 for(const obj of [{object:'checkout.session',subscription:sub.id,metadata:sub.metadata},{object:'invoice',parent:{subscription_details:{subscription:sub.id,metadata:sub.metadata}}},{object:'subscription',...sub}]){
   applied=null;assert.equal(await hook(db,event(obj)),true);
   assert.equal(applied.status,'trialing');assert.equal(applied.attempt,'A');
 }
 sub.status='canceled';await hook(db,event({object:'subscription',...sub}));assert.equal(applied.status,'expired');
 price.unit_amount=1;await assert.rejects(hook(db,event({object:'subscription',...sub})),/Invalid Stripe terms/);
});
