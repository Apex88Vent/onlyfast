import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

test('checkout diagnostics enforce isolation, deduplication, control and PT dates', async()=>{
  const db=new PGlite();
  const owner='00000000-0000-4000-a000-000000000001', user='00000000-0000-4000-a000-000000000002', tester='00000000-0000-4000-a000-000000000003';
  const migration=readFileSync(new URL('../supabase/migrations/20261230190000_checkout_diagnostics.sql',import.meta.url),'utf8');
  try {
    await db.exec(`
      create role authenticated; create role anon; create schema auth; create schema onlyfast_private;
      create schema cron; create function cron.schedule(text,text,text) returns int language sql as 'select 1';
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function public.of_is_owner() returns boolean language sql as $$ select auth.uid()='${owner}' $$;
      create table auth.users(id uuid primary key,created_at timestamptz,email_confirmed_at timestamptz,deleted_at timestamptz);
      create table public.beta_tester_accounts(user_id uuid,is_test_account boolean);
      create table public.user_subscriptions(user_id uuid,onboarding_step text);
      create table onlyfast_private.billing2027_products(id text,environment text);
      create table onlyfast_private.billing2027_events(user_id uuid,event_type text,processed_at timestamptz,outcome text,evidence jsonb);
      insert into auth.users values ('${user}',now(),now(),null),('${tester}',now(),now(),null);
      insert into public.beta_tester_accounts values ('${tester}',true);
      insert into public.user_subscriptions values ('${user}','plan');
      insert into onlyfast_private.billing2027_products values ('p','production');
      insert into onlyfast_private.billing2027_events select '${user}','AUTHENTICATED_SYNC',now(),'applied',
        jsonb_build_object('verified_subscriptions',jsonb_build_array(jsonb_build_object('registry_id','p','started_at',now(),'status','trialing'))) from generate_series(1,2);
    `);
    await db.exec(migration);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261230231000_checkout_unavailable.sql',import.meta.url),'utf8'));
    const report="select public.of_checkout_report((now() at time zone 'America/Los_Angeles')::date-1,(now() at time zone 'America/Los_Angeles')::date) d";
    const fault="select public.of_checkout_fault('unavailable_error','android')";
    const event=`select public.of_checkout_event('${user}','sent','android','pro_month','${user}')`;
    await db.exec("set role anon");
    await assert.rejects(db.exec(fault),/permission denied/);
    await db.exec(`reset role; set role authenticated; set test.uid='${user}'`);
    await assert.rejects(db.exec(report),/privilege|permission/i);
    await assert.rejects(db.exec('select * from onlyfast_private.checkout_events'),/permission denied/);
    await db.exec(fault+';'+event);
    await db.exec(`reset role; update onlyfast_private.checkout_diagnostics_control set enabled=true; set role authenticated; set test.uid='${tester}'`);
    await db.exec(fault+';'+event);
    await db.exec(`set test.uid='${user}'`);
    await assert.rejects(db.exec("select public.of_checkout_fault('raw data','ios')"),/check constraint/);
    await db.exec(event+';'+event+';'+fault+';'+fault);
    await db.exec(`set test.uid='${owner}'`);
    await db.exec(event);
    const d=(await db.query(report)).rows[0].d;
    assert.deepEqual([d.registered,d.discipline,d.classSelected,d.completed,d.activated,d.synced],[1,1,1,0,1,1]);
    assert.deepEqual(d.actions,{sent:1});
    assert.deepEqual(d.faultTotals,{android:2});
    assert.equal(d.recent.length,1);
    assert.equal(d.faults.length,1);
    assert.deepEqual(Object.keys(d.faults[0]).sort(),['bucket','category','device','hits']);
    assert.ok(!JSON.stringify(d).includes(user));
    await assert.rejects(db.exec("select public.of_checkout_report(current_date,current_date-1)"),/Invalid dates/);
    await db.exec('reset role;delete from auth.users');
    assert.equal((await db.query('select * from onlyfast_private.checkout_events')).rows.length,0);
  } finally { await db.close(); }
});
