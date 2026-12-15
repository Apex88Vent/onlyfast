import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { trialAudit } from '../qa/automation/legacy-pro-audit.mjs';

function trial(cancelled = false, start = Date.parse('2026-12-13T10:00Z')) {
  const id = crypto.randomUUID(), receipt = crypto.randomUUID();
  const end = start + 7 * 86400000;
  const body = {
    app_user_id: id, original_app_user_id: id, transaction_id: receipt, original_transaction_id: receipt,
    period_type: 'TRIAL', product_id: 'app.onlyfast.pro.monthly', store: 'APP_STORE', environment: 'PRODUCTION',
    purchased_at_ms: start, expiration_at_ms: end, event_timestamp_ms: start + 567, price_in_purchased_currency: 0,
    currency: cancelled ? 'MXN' : 'USD', is_family_share: false, entitlement_ids: ['OnlyFast Pro'],
  };
  const initial = { app_id: 'app82192c9834', type: 'PURCHASES_INITIAL_PURCHASE', body };
  const cancel = { ...initial, type: 'PURCHASES_CANCELLATION',
    body: { ...body, cancel_reason: 'UNSUBSCRIBE', event_timestamp_ms: start + 60001 } };
  return { id, more: false, e: cancelled ? [cancel, initial] : [initial], s: {
    customer_id: id, original_customer_id: id, store_subscription_identifier: receipt,
    status: 'trialing', environment: 'production', product_id: 'proda39dd87405', store: 'app_store',
    gives_access: true, ownership: 'purchased', starts_at: new Date(start).toISOString(),
    current_period_starts_at: new Date(start).toISOString(), current_period_ends_at: new Date(end).toISOString(),
    auto_renewal_status: cancelled ? 'will_not_renew' : 'will_renew',
    entitlements: { items: [{ lookup_key: 'OnlyFast Pro' }] },
  } };
}

test('RevenueCat trial screening rejects unverifiable or conflicting records', () => {
  const x = trial(), y = trial();
  for (const s of [{ environment:'sandbox' }, { product_id:'new' }, { gives_access:false },
    { ownership:'family_shared' }, { original_customer_id:y.id }, { auto_renewal_status:'will_not_renew' },
    { pending_payment:true }, { status:'expired' }, { entitlements:{items:[]} }]) {
    assert.throws(() => trialAudit([{...x,s:{...x.s,...s}}]), /Review/);
  }
  for (const body of [{is_family_share:true},{price_in_purchased_currency:5},{original_transaction_id:'other'},
    {environment:'SANDBOX'},{app_user_id:y.id},{period_type:'NORMAL'},{expiration_at_ms:0}]) {
    assert.throws(() => trialAudit([{...x,e:[{...x.e[0],body:{...x.e[0].body,...body}}]}]), /Review/);
  }
  for (const rows of [[],[x,x],[{...x,more:true}],[{...x,e:[]}],[trial(false,Date.parse('2027-01-01T08:00Z'))]]) {
    assert.throws(() => trialAudit(rows), /Review/);
  }
  assert.equal(trialAudit([trial(false,Date.parse('2026-12-25T08:00Z'))]).summary.crossesCutoff,1);
});

test('aggregate read-only SQL detects missing, altered and misassigned evidence without exporting IDs', async () => {
  const db = new PGlite();
  try {
    const rows = [trial(true),trial(),trial(true)];
    const {sql,summary} = trialAudit(rows);
    assert.deepEqual(summary,{active:3,renewing:1,nonrenewing:2,crossesCutoff:0,localCurrency:2});
    assert.equal(sql,trialAudit([...rows].reverse()).sql);
    assert.match(sql,/^begin isolation level repeatable read read only;/);
    assert.doesNotMatch(sql,/\b(insert|update|delete|alter|grant|revoke|truncate|drop)\b/i);
    await db.exec(`
      create schema onlyfast_private;
      create function onlyfast_private.assert_billing2027_production() returns void language plpgsql as $$begin return; end$$;
      create table public.user_subscriptions(user_id uuid, revenuecat_app_user_id text, revenuecat_product_id text,
        revenuecat_store text,revenuecat_entitlement_ids text[],plan text,status text,revenuecat_status text,
        revenuecat_plan text,revenuecat_expires_at timestamptz);
      create table public.revenuecat_webhook_events(user_id uuid,event_type text,event_at timestamptz);
      create table onlyfast_private.billing2027_provider_state(user_id uuid,registry_id text,provider_key text,
        status text,provider text,started_at timestamptz,expires_at timestamptz,trial_ends_at timestamptz,
        observed_at timestamptz,transaction_id text,lineage_id text);
      create table onlyfast_private.billing2027_receipt_owners(user_id uuid,provider text,store text,receipt_id text);
      create table onlyfast_private.billing2027_protection(legacy_plan text,status text);
      create table onlyfast_private.billing2027_release_controls(enabled boolean,starts_at timestamptz);
      create table onlyfast_private.billing2027_verified_trial_terms(user_id uuid);
      create table onlyfast_private.billing2027_events(provider text,outcome text);
    `);
    for(const {id,s,e} of rows){
      const txn=s.store_subscription_identifier;
      assert.ok(!sql.includes(id) && !sql.includes(txn));
      await db.query(`insert into public.user_subscriptions values($1::uuid,$1::uuid::text,'app.onlyfast.pro.monthly',
        'app_store',array['OnlyFast Pro'],'pro','active','active','pro',$2)`,[id,s.current_period_ends_at]);
      for(const ev of e) await db.query('insert into public.revenuecat_webhook_events values($1,$2,$3)',
        [id,ev.type.slice(10),new Date(ev.body.event_timestamp_ms)]);
      await db.query(`insert into onlyfast_private.billing2027_provider_state values($1,'apple_pro_production',
        'app_store:app.onlyfast.pro.monthly','trialing','revenuecat',$2,$3,$3,$2,$4,$4)`,
        [id,s.starts_at,s.current_period_ends_at,txn]);
    }
    // Freeze the fixture clock only, so the prelaunch audit remains reproducible after launch.
    const check = async () => Object.fromEntries((await db.exec(sql.replace('>now()',">'2026-12-15 00:00Z'")))
      .flatMap(r=>r.rows).map(r=>[r.label,r.result]));
    assert.equal((await check()).owners,'REVIEW');
    await db.exec(`insert into onlyfast_private.billing2027_receipt_owners
      select user_id,provider,'app_store',prefix||transaction_id from onlyfast_private.billing2027_provider_state
      cross join (values(''),('lineage:')) as p(prefix)`);
    const result=await check();
    for(const name of ['accounts','webhooks','owners']) assert.equal(result[name],'MATCH');
    await db.query(`update public.revenuecat_webhook_events set event_at=event_at+interval '1 millisecond' where user_id=$1`,[rows[1].id]);
    await db.query('update onlyfast_private.billing2027_receipt_owners set user_id=$1 where user_id=$2',[rows[0].id,rows[1].id]);
    await db.exec("update public.user_subscriptions set revenuecat_expires_at=revenuecat_expires_at+interval '1 second'");
    const changed=await check();
    for(const name of ['accounts','webhooks','owners']) assert.equal(changed[name],'REVIEW');
    await db.exec('delete from onlyfast_private.billing2027_provider_state; delete from onlyfast_private.billing2027_receipt_owners');
    assert.equal((await check()).owners,'NO CAPTURE');
  } finally { await db.close(); }
});
