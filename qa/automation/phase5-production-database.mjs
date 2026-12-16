import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { bootstrap2027Sequence, TESTING_PROJECT_REF } from '../../scripts/prepare-2027-bootstrap.mjs';
import { archiveAuthFixture, asRole } from '../../tests/helpers/archive2027.mjs';
import { billingClock, billingRpc } from '../../tests/helpers/billing2027.mjs';

const sql = name => readFile(new URL('../../supabase/production-2027/' + name + '.sql', import.meta.url), 'utf8');
const legacyMigration = 'supabase/migrations/20261124155556_onlyfast_2027_account_track_trace.sql';
const historicalTrace = execFileSync('git', ['show', '647a99d3:' + legacyMigration], { encoding: 'utf8', windowsHide: true });
const roles = 'create role anon; create role authenticated; create role service_role bypassrls;';
const db = new PGlite();
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const stripe = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const teams = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

try {
  await db.exec(roles + archiveAuthFixture);
  const sequence = await bootstrap2027Sequence(TESTING_PROJECT_REF);
  for (const entry of sequence.entries.slice(0, -2)) {
    await db.exec(entry.sql.replace(/^create extension if not exists (pgcrypto|pg_cron).*$/gmi, ''));
  }
  await db.exec(historicalTrace);
  await db.exec(`alter table auth.users add column created_at timestamptz default '2026-12-01 UTC';
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key,name text);
    insert into supabase_migrations.schema_migrations values('20261124222807','onlyfast_2027_account_track_trace');
    insert into auth.users(id) values('${owner}'),('${other}'),('${stripe}'),('${teams}');
    insert into public.user_subscriptions(user_id,plan,status,stripe_customer_id,stripe_subscription_id,current_period_end)
      values('${stripe}','pro','active','cus_fixture','sub_fixture','2030-01-01 UTC');
    select public.onlyfast_apply_revenuecat('${other}',
      '{"plan":"pro","status":"active","product_id":"app.onlyfast.pro.monthly","store":"app_store",
        "entitlement_ids":["OnlyFast Pro"],"expires_at":"2030-01-01T00:00:00Z","observed_at":"2026-12-01T00:00:00Z"}');`);

  // A testing marker is denied even if a production migration ledger exists.
  await db.exec('create table onlyfast_private.testing_2027_environment (project_ref text);');
  await assert.rejects(db.exec(await sql('001-production-controls')), /ONLYFAST_PRODUCTION_CATALOG_OR_SOURCE_DRIFT/);
  await db.exec('rollback; drop table onlyfast_private.testing_2027_environment;');
  await db.exec(await sql('preflight'));
  const retention = await sql('retention-fingerprints');
  const before = await db.exec(retention);
  for (const migration of ['001-production-controls','002-production-billing-ledger','003-production-pro-continuity','004-production-release-and-track-trace']) {
    await db.exec(await sql(migration));
  }
  await db.exec(await sql('verify-install'));
  assert.deepEqual(await db.exec(retention), before);

  const first = { registry_id:'apple_pro_production',provider_key:'app_store:app.onlyfast.pro.monthly',
    status:'active',started_at:'2026-12-01T00:00:00Z',period_started_at:'2026-12-01T00:00:00Z',
    expires_at:'2027-01-02T00:00:00Z',lineage_id:'original-pro',transaction_id:'first-charge',
    price_amount:5,price_unit:'major',currency:'USD',will_renew:true };
  const apply = (uid, event, observed_at, item, environment='production') => billingRpc(db, 'billing2027_apply_snapshot',
    [uid, JSON.stringify({provider:'revenuecat',environment,observed_at,subscriptions:[item]}),event,'RENEWAL']);
  const clock = '2026-12-02T01:00:00Z';
  await billingClock(db,clock);
  await assert.rejects(apply(owner,'one',clock,first), /PRODUCTION_INGESTION_DISABLED/);
  await db.exec("update onlyfast_private.billing2027_release_controls set enabled=true where control='ingestion'");
  await asRole(db,'service_role');
  await assert.rejects(apply(owner,'sandbox',clock,first,'sandbox'), /INVALID_BILLING_SNAPSHOT/);
  await assert.rejects(apply(owner,'new',clock,{...first,registry_id:'prod94524e0912',provider_key:'app_store:app.onlyfast.2027.sportsman'}), /PRODUCTION_NEW_PRODUCT_INGESTION_DISABLED/);
  assert.equal(await apply(owner,'one',clock,first), 'applied');
  assert.equal(await apply(owner,'one',clock,first), 'duplicate');
  assert.equal(await apply(owner,'older','2026-12-02T00:59:59Z',first), 'stale');
  await assert.rejects(apply(other,'foreign',clock,first), /RECEIPT_ALREADY_LINKED_REVIEW_TRANSFER/);
  await asRole(db,'authenticated',other);
  const decemberAccount = await billingRpc(db, 'get_onlyfast_2027_billing_status');
  assert.equal(decemberAccount.user_id, other);
  assert.equal(decemberAccount.tier, 'pro');
  assert.ok(Object.values(await billingRpc(db,'get_onlyfast_2027_release_controls')).every(value => value === false));
  await assert.rejects(apply(other,'forged',clock,first), /permission denied/);
  await assert.rejects(billingRpc(db,'claim_onlyfast_2027_sportsman'), /CLAIM_DISABLED/);
  await asRole(db,'authenticated',stripe);
  assert.equal((await billingRpc(db,'get_onlyfast_2027_billing_status')).tier,'pro');
  await asRole(db,'postgres');
  assert.deepEqual(await db.exec(retention), before);

  await db.exec("update onlyfast_private.billing2027_release_controls set enabled=true where control in ('entitlement_enforcement','january_activation','track_trace')");
  const periods = Array.from({length: 14}, (_, i) => {
    const start = new Date(Date.UTC(2027,i,1)).toISOString();
    const end = new Date(Date.UTC(2027,i+1,2)).toISOString();
    return {start,end};
  });
  for (const [i, {start,end}] of periods.entries()) {
    await billingClock(db,start);
    assert.equal(await apply(owner,'renewal-'+i,start,{...first,period_started_at:start,expires_at:end,transaction_id:'charge-'+i}), 'applied');
  }
  await asRole(db,'authenticated',owner);
  const protectedAccount = await billingRpc(db,'get_onlyfast_2027_billing_status');
  assert.equal(protectedAccount.tier,'pro');
  assert.equal(protectedAccount.grandfathered,true);
  assert.equal(protectedAccount.protection_ends_at,null);
  const session = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const trace = (uid,action,params={}) => billingRpc(db,'onlyfast_track_trace_2027',[uid,action,JSON.stringify(params)]);
  await assert.rejects(trace(other,'list_track_trace_sessions'), /Track Trace access unavailable/);
  assert.equal(await trace(owner,'create_track_trace_session',{p_session_id:session,p_name:'Synthetic continuity run'}),session);
  await asRole(db,'postgres');
  const latest = periods.at(-1);
  await asRole(db,'authenticated',other);
  assert.equal((await billingRpc(db,'get_onlyfast_2027_billing_status')).tier,'unsubscribed');
  await asRole(db,'postgres');
  await db.exec("update onlyfast_private.billing2027_release_controls set enabled=true where control='new_product_ingestion'");
  await apply(other,'sportsman',latest.start,{...first,registry_id:'prod01fa8df53f',provider_key:'play_store:onlyfast2027sportsman:monthly',
    started_at:latest.start,period_started_at:latest.start,expires_at:latest.end,lineage_id:'original-sportsman',
    transaction_id:'sportsman-charge',price_amount:4.99});
  await apply(teams,'teams',latest.start,{...first,registry_id:'play_teams_production',provider_key:'play_store:teams:teams',
    period_started_at:latest.start,expires_at:latest.end,lineage_id:'original-teams',transaction_id:'teams-charge',price_amount:7.99});
  await asRole(db,'authenticated',other);
  assert.equal((await billingRpc(db,'get_onlyfast_2027_billing_status')).tier,'sportsman');
  await assert.rejects(trace(other,'create_track_trace_session',{p_session_id:session,p_name:'Sportsman run'}), /Track Trace access unavailable/);
  await asRole(db,'authenticated',teams);
  assert.equal((await billingRpc(db,'get_onlyfast_2027_billing_status')).tier,'factory');
  assert.deepEqual(await trace(teams,'list_track_trace_sessions'), []);
  await asRole(db,'postgres');
  const cancelAt = '2028-02-02T00:00:00Z';
  const expireAt = '2028-03-03T00:00:00Z';
  await billingClock(db,cancelAt);
  assert.equal(await apply(owner,'cancel',cancelAt,{...first,period_started_at:'2028-02-01T00:00:00Z',
    expires_at:expireAt,price_amount:null,currency:null,lineage_id:null,transaction_id:'charge-13',will_renew:false}), 'applied');
  await asRole(db,'authenticated',owner);
  const canceledAccount = await billingRpc(db,'get_onlyfast_2027_billing_status');
  assert.equal(canceledAccount.tier,'pro');
  assert.equal(canceledAccount.grandfathered,true);
  assert.equal(canceledAccount.will_renew,false);
  await asRole(db,'postgres');
  await billingClock(db,expireAt);
  assert.equal(await apply(owner,'expire',expireAt,{...first,period_started_at:'2028-02-01T00:00:00Z',
    expires_at:expireAt,status:'expired',transaction_id:'charge-13',will_renew:false}), 'applied');
  await asRole(db,'authenticated',owner);
  const expiredAccount = await billingRpc(db,'get_onlyfast_2027_billing_status');
  assert.equal(expiredAccount.tier,'unsubscribed');
  assert.equal(expiredAccount.grandfathered,false);
  assert.equal((await trace(owner,'list_track_trace_sessions'))[0].id,session);
  await assert.rejects(trace(owner,'create_track_trace_session',{p_session_id:session,p_name:'Second run'}), /Track Trace access unavailable/);
  await asRole(db,'postgres');
  await db.query('delete from public.onlylaps_timing_sessions where id=$1',[session]);
  assert.deepEqual(await db.exec(retention), before);
  console.log('PASS — production catalog guard, migration order, retention, private grants, ingestion holds, replay, account ownership, legacy Teams, Sportsman Track Trace denial and Pro continuity through February 2028.');
} finally {
  await db.close();
}
