import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('web Stripe checkout enforces the server catalog, trials, ownership, idempotency and expiration',async()=>{
 const db=new PGlite();
 const u='00000000-0000-4000-8000-000000000001';
 const query=async(sql,args=[])=> (await db.query(sql,args)).rows[0]?.v;
 try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create schema onlyfast_private;
 create table auth.users(id uuid primary key);insert into auth.users values('${u}');
 create table public.user_subscriptions(user_id uuid,stripe_status text,stripe_subscription_id text,revenuecat_product_id text);
 create table public.beta_tester_accounts(user_id uuid,is_test_account boolean);
 create table onlyfast_private.billing2027_products(id text primary key,provider text,environment text,app_id text,store text,product_id text,base_plan text,interval text,tier text,legacy boolean,enabled boolean,intro_days int,duration_verified boolean);
 create table onlyfast_private.billing2027_provider_state(user_id uuid,provider text,provider_key text,registry_id text,lineage_id text,transaction_id text,status text,started_at timestamptz,expires_at timestamptz,trial_ends_at timestamptz,will_renew boolean,price_amount numeric,price_unit text,currency text,observed_at timestamptz,primary key(user_id,provider,provider_key));
 create table onlyfast_private.billing2027_events(provider text,event_id text,user_id uuid,event_type text,observed_at timestamptz,processed_at timestamptz,outcome text,evidence jsonb,primary key(provider,event_id,user_id));
 create function onlyfast_private.billing2027_feature_enabled(text) returns boolean language sql as $$select true$$;
 create function onlyfast_private.billing2027_tier(uuid) returns text language sql as $$select coalesce((select 'pro' from onlyfast_private.billing2027_provider_state where user_id=$1 and status='trialing'),'unsubscribed')$$;
 `);
 const migration=readFileSync(new URL('../supabase/migrations/20261230235000_web_checkout.sql',import.meta.url),'utf8');
 await db.exec(migration.replaceAll('now()', "timestamptz '2026-12-31 12:00Z'"));
 const act=(op,args={})=>query('select public.web2027_action($1,$2,$3) v',[u,op,args]);
 const apply=x=>query('select public.web2027_apply($1) v',[x]);
 assert.equal((await act('options')).enabled,false);
 await db.exec('update onlyfast_private.web2027_config set enabled=true; set role authenticated');
 await assert.rejects(act('options'),/permission denied/);
 await assert.rejects(apply({}),/permission denied/);
 await db.exec('reset role');
 const promo={product:'stripe2027_pro_month',code:'TULSA2027',days:30};
 assert.equal((await act('start',{...promo,code:'BAD'})).error,'code');
 assert.equal((await act('start',{...promo,product:'stripe2027_pro_year'})).error,'code');
 assert.equal((await act('start',{...promo,days:14})).error,'terms');
 for(const [product,days] of [['sportsman',0],['pro_month',14],['pro_year',14],['factory',0]]){
   const res=await act('start',{product:'stripe2027_'+product,days});
   assert.equal(res.days,days);
   const body={attempt:res.attempt,session:'cs_'+product};
   await act('bind',body);await act('close',body);
 }
 const a=await act('start',promo);
 assert.equal(a.days,30);assert.equal((await act('start',promo)).attempt,a.attempt);
 assert.equal((await act('start',{product:'stripe2027_factory',days:0})).error,'open');
 await act('bind',{attempt:a.attempt,session:'cs_test'});
 const payload={attempt:a.attempt,price:a.price,subscription:'sub_X',customer:'cus_X',observed_at:'2026-12-31T01:00Z',started_at:'2026-12-31T01:00Z',expires_at:'2027-01-30T01:00Z',event:'evt_X',amount:799,status:'trialing',renews:true};
 await assert.rejects(apply({...payload,price:'other'}));
 assert.equal(await apply(payload),'applied');
 assert.equal(await apply(payload),'duplicate');
 assert.equal((await act('start',promo)).enabled,false);
 assert.equal((await act('portal')).customer,'cus_X');
 await assert.rejects(apply({...payload,subscription:'sub_Y'}));
 assert.equal(await apply({...payload,status:'expired',event:'evt_Y',observed_at:'2027-01-30T01:00Z'}),'applied');
 assert.equal(await apply({...payload,event:'evt_Z'}),'older');
 assert.equal((await act('options')).eligible,false);
 assert.equal((await act('start',promo)).error,'code');
 }finally{await db.close()}
});
