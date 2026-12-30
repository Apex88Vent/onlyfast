import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { stripeCall, syncWeb, portalConfig, preflight, checkPrice } from "./web.ts";
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const site='https://onlyfast.app';
const plans:Record<string,string>={
 '$rc_monthly':'stripe2027_pro_month','$rc_annual':'stripe2027_pro_year',
 '$rc_custom_sportsman_monthly':'stripe2027_sportsman','$rc_custom_factory_monthly':'stripe2027_factory'
};
let readyUntil=0;
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store',Vary:'Origin'};
 const send=(data:unknown,status=200)=>Response.json(data,{status,headers});
 try {
   if(req.method==='GET' && new URL(req.url).pathname.endsWith('/ready')){
     if(readyUntil<Date.now()){
       await preflight();
       readyUntil=Date.now()+60000;
     }
     return send({ready:true});
   }
   if(![site,'https://www.onlyfast.app'].includes(origin)||/median|gonative/i.test(req.headers.get('user-agent')||''))return send({},403);
   if(req.method==='OPTIONS')return new Response(null,{headers});
   if(req.method!=='POST')return send({},405);
   const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
   if(!token)return send({},401);
   const {data:{user},error}=await db.auth.getUser(token);
   if(error||!user?.email_confirmed_at||!user.email)return send({},401);
   const u=user.id;
   const action=async(op:string,args:Record<string,unknown>={})=>{
     const r=await db.rpc('web2027_action',{u,op,args});
     if(r.error)throw Error('Account check failed');
     return r.data;
   };
   const input=await req.json();
   if(input.user!==u)return send({},403);
   if(input.op==='portal'){
     const {customer}=await action('portal');
     if(!customer)return send({legacy:true});
     const portal=await stripeCall('billing_portal/sessions',{customer,configuration:portalConfig,return_url:site+'/app'});
     return send({url:portal.url});
   }
   if(input.op==='options')return send(await action('options'));
   if(!['start','verify','cancel'].includes(input.op))return send({},400);
   const current=await action('current');
   if(current.session){
     const session=await stripeCall('checkout/sessions/'+encodeURIComponent(current.session));
     if(!session.livemode||session.metadata?.onlyfast_web2027!==current.attempt||session.client_reference_id!==u)throw Error('Invalid session');
     if(session.status==='complete'){
       const state=await syncWeb(db,session.subscription,'verify:'+crypto.randomUUID(),current.attempt);
       if(state!=='expired')return send({state});
     } else if(session.status==='expired'||input.op==='cancel'){
       if(session.status==='open')await stripeCall('checkout/sessions/'+session.id+'/expire',{});
       await action('close',{attempt:current.attempt,session:session.id});
     } else if(session.status==='open' && input.op==='start' && (session.metadata.plan!==input.plan || session.metadata.days!==String(input.days))){
       return send({error:'open'});
     }
   }
   if(input.op!=='start')return send({state:'none'});
   if(!Object.hasOwn(plans,input.plan)||typeof input.code!=='string'||input.code.length>30||![0,14,30].includes(input.days))return send({},400);
   const decision=await action('start',{product:plans[input.plan],code:input.code.trim().toUpperCase(),days:input.days});
   if(!decision.enabled)return send({error:decision.error||'blocked'});
   if(decision.session){
     const prior=await stripeCall('checkout/sessions/'+decision.session);
     if(prior.status!=='open'||prior.client_reference_id!==u||prior.metadata.onlyfast_web2027!==decision.attempt)return send({error:'pending'});
     return send({url:prior.url});
   }
   const price=await stripeCall('prices/'+decision.price);
   checkPrice(price);
   if(!price.active)throw Error('Plan unavailable');
   const a=decision.attempt;
   const session=await stripeCall('checkout/sessions',{
     mode:'subscription',client_reference_id:u,customer_email:user.email,
     'payment_method_types[0]':'card',payment_method_collection:'always',
     'line_items[0][price]':price.id,'line_items[0][quantity]':'1',
     'metadata[onlyfast_web2027]':a,'metadata[plan]':input.plan,'metadata[days]':String(decision.days),
     'subscription_data[metadata][onlyfast_web2027]':a,
     ...(decision.days?{'subscription_data[trial_period_days]':String(decision.days)}:{}),
     success_url:site+'/upgrade?web_checkout=verify',
     cancel_url:site+'/upgrade?web_checkout=cancel'
   },'web2027-'+a);
   if(!session.livemode||session.client_reference_id!==u||!session.url)throw Error('Invalid checkout');
   await action('bind',{attempt:a,session:session.id});
   return send({url:session.url});
 } catch(e) {
   console.error('Web checkout unavailable',e instanceof Error && /^Stripe request failed \d+$/.test(e.message)?e.message:'verification error');
   return send({error:'unavailable'},503);
 }
});
