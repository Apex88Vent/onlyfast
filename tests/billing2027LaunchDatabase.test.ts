import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('database lease rejects early and overlapping mutations, preserves ingest on hold, and rejects public callers', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create schema cron;
      create schema vault;
      create schema onlyfast_private;
      create function auth.role() returns text language sql as $$
        select current_setting('request.jwt.claim.role', true)
      $$;
      create function onlyfast_private.assert_billing2027_production() returns void language sql as $$ select $$;
      create function onlyfast_private.fixture_clock() returns timestamptz language sql as $$
        select current_setting('onlyfast.fixture.clock')::timestamptz
      $$;
      create table onlyfast_private.billing2027_release_controls(control text primary key, enabled boolean, starts_at timestamptz);
      insert into onlyfast_private.billing2027_release_controls values
        ('ingestion',true,null),('january_activation',false,null),('offering_selection',false,null),
        ('new_product_ingestion',false,null),('entitlement_enforcement',false,null),
        ('onboarding',false,null),('track_trace',false,null),('purchase_ui',false,null);
      create function onlyfast_private.billing2027_feature_enabled(name text) returns boolean language sql as $$
        select enabled from onlyfast_private.billing2027_release_controls where control=name
      $$;
      create function onlyfast_private.billing2027_release_started() returns boolean language sql as $$
        select enabled and starts_at <= onlyfast_private.fixture_clock()
        from onlyfast_private.billing2027_release_controls where control='january_activation'
      $$;
      create table public.user_subscriptions(user_id uuid, revenuecat_product_id text, subscription_source text, status text);
      create table onlyfast_private.billing2027_cohorts(cohort text, eligible boolean);
      create table onlyfast_private.billing2027_protection(status text);
      create table cron.job_run_details(status text, command text, start_time timestamptz);
      create table vault.secrets(name text);
      create table vault.decrypted_secrets(name text, decrypted_secret text);
      create function vault.create_secret(text,text,text) returns uuid language sql as $$ select gen_random_uuid() $$;
    `);
    const file = new URL('../supabase/production-2027/january-2027-launch-worker.sql', import.meta.url);
    const sql = (await readFile(file, 'utf8')).replace('clock_timestamp()', 'onlyfast_private.fixture_clock()');
    await db.exec(sql);
    const setClock = (now: string) => db.query("select set_config('onlyfast.fixture.clock', $1, false)", [now]);
    const rpc = async (step: string, token: string | null = null, code: string | null = null) =>
      (await db.query<{ payload: { phase?: string } | null }>(
        'select public.billing2027_launch_worker($1, $2, $3) as payload', [step, token, code])).rows[0].payload;
    const state = async () => Object.fromEntries((await db.query<{ control: string; enabled: boolean }>(
      'select control, enabled from onlyfast_private.billing2027_release_controls')).rows.map(row => [row.control, row.enabled]));
    const first = 'ccd303ec-b0b5-43a1-8a25-7c8fd80a0de3';
    const next = '5ad52f0c-441e-4582-9562-82508ba81db1';
    await setClock('2027-01-01T07:59:59Z');
    await db.exec("set role anon; select set_config('request.jwt.claim.role','anon',false)");
    await assert.rejects(() => rpc('inspect'), /permission denied/);
    await db.exec("reset role; set role service_role; select set_config('request.jwt.claim.role','service_role',false)");
    await assert.rejects(() => rpc('acquire', first), /LAUNCH_TOO_EARLY/);
    await setClock('2027-01-01T08:00:00Z');
    assert.equal((await rpc('acquire', first))?.phase, 'pending');
    assert.equal(await rpc('acquire', next), null);
    await rpc('begin', first);
    await assert.rejects(() => rpc('activate', next), /LAUNCH_LEASE_LOST/);
    await setClock('2027-01-01T08:05:01Z');
    assert.equal((await rpc('acquire', next))?.phase, 'cutover');
    await rpc('activate', next);
    await rpc('hold', next, 'UNIT_TEST_FAILURE');
    await rpc('complete', next);
    await db.exec('reset role');
    assert.deepEqual(await state(), {
      ingestion: true, january_activation: true, offering_selection: true, new_product_ingestion: true,
      entitlement_enforcement: true, onboarding: true, track_trace: true, purchase_ui: false,
    });
    assert.equal((await rpc('inspect'))?.phase, 'held');
  } finally {
    await db.close();
  }
});
