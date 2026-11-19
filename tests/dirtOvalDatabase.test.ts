// Disposable PostgreSQL: actual serializers, column types and existing RLS.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { stagingSequence } from '../scripts/prepare-staging-database.mjs';
import { REFINED_DIRT_CLASSES, isLegacyRefinedDirtClass } from '../src/lib/dirtOvalSetupSchemas.ts';
import { getClassConfig } from '../src/lib/classConfigs.ts';
import { componentFunction } from './setupLibraryHarness.ts';
import { buildBetaAccessSnapshot, setCachedBetaAccess, clearCachedBetaAccess } from '../src/lib/betaFeatures.ts';

test('seven refined sheets persist in PostgreSQL; normal legacy access and Winged library gate are preserved', async () => {
  const db = new PGlite(), normal = randomUUID(), tester = randomUUID();
  const role = async (id?: string) => {
    await db.exec('reset role');
    if (id) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec('set role authenticated');
    }
  };
  const insert = async (payload: Record<string, unknown>) => {
    const keys = Object.keys(payload);
    return (await db.query<Record<string, unknown>>(`insert into public.race_setups (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning *`,
      keys.map(k => payload[k] && typeof payload[k] === 'object' ? JSON.stringify(payload[k]) : payload[k]))).rows[0];
  };
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema extensions;
      create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('sub',auth.uid()) $$;
      grant usage on schema auth,public to anon,authenticated,service_role;
      create schema cron; create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;`);
    // Retain production's legacy library gate. No schema or policy is modified by this refinement.
    for (const entry of (await stagingSequence()).entries.filter(e => !/restore_racing_onboarding|enable_road_racing/.test(e.source))) {
      await db.exec(entry.sql.toString('utf8').replace(/^create extension if not exists pgcrypto(?: with schema extensions)?;\r?$/gmi, '')
        .replace(/^create extension if not exists pg_cron with schema pg_catalog;\r?$/gmi, ''));
    }
    for (const name of ['20261105090932_phase1_membership_and_sharing.sql', '20261105090937_phase1_setup_and_usage_authorization.sql', '20261105091108_phase1_restrict_legacy_access.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8'));
    }
    await db.exec('drop policy if exists race_setups_select_via_share on public.race_setups; drop policy if exists race_setups_select_via_unexpired_public_share on public.race_setups;');
    for (const id of [normal, tester]) {
      await db.query('insert into auth.users(id,email) values($1,$2)', [id, id + '@example.invalid']);
      await db.query("insert into public.user_subscriptions(user_id,plan,status,active_race_class) values($1,'pro','active','Modified')", [id]);
    }
    await db.query("insert into public.beta_tester_accounts(user_id,is_test_account,beta_features_enabled,tester_kind) values($1,true,true,'experimental')", [tester]);
    await db.query("insert into public.user_feature_flags(user_id,feature_key,enabled) values($1,'test_account_full_access',true)", [tester]);
    await db.exec('grant select,insert,update,delete on public.race_setups to authenticated;');
    const frozen = JSON.parse(await readFile(new URL('./fixtures/dirtOvalPreRefinement.json', import.meta.url), 'utf8'));
    const load = componentFunction('CreateBaseSetupView.tsx', 'loadTemplateIntoState');
    const loadRace = componentFunction('SetupDashboard.tsx', 'loadSetupIntoState');
    for (const id of REFINED_DIRT_CLASSES) {
      const owner = isLegacyRefinedDirtClass(id) ? normal : tester;
      await role();
      await db.query('update public.user_subscriptions set active_race_class=$1 where user_id=$2', [id, owner]);
      if (owner === tester) setCachedBetaAccess(buildBetaAccessSnapshot({ user_id: tester, is_test_account: true, beta_features_enabled: true, tester_kind: 'experimental' }, [{ feature_key: 'test_account_full_access', enabled: true }]));
      else clearCachedBetaAccess();
      const save = componentFunction('CreateBaseSetupView.tsx', 'buildPayload', { user: { id: owner } });
      const raceSave = componentFunction('SetupDashboard.tsx', 'buildPayload', { user: { id: owner } });
      await role(owner);
      const old = await insert({ ...frozen.classes[id].base, user_id: owner });
      const updated = save(load(old));
      const saved = (await db.query<Record<string, unknown>>('update public.race_setups set custom_fields=$1 where id=$2 returning *', [JSON.stringify(updated.custom_fields), old.id])).rows[0];
      assert.deepEqual(saved.custom_fields, updated.custom_fields);
      const config = getClassConfig(id);
      const values = Object.fromEntries(config.extraSections.flatMap(s => s.fields).map(f => [f.key, f.options?.find(o => o.value)?.value || (f.type === 'number' ? '12.125' : 'red / 4-hole / 22-26')]));
      const state = { ...load(saved), ...values, setup_name: 'New base', raceDate: '2026-11-19', notes: 'Keep notes\n0' };
      const base = await insert(save(state));
      const copy = await insert(save({ ...load(base), setup_name: 'Renamed copy' }));
      const race = await insert(raceSave(load(copy), 'base', 'Race from base'));
      const heat = await insert(raceSave(loadRace(race), 'heat', 'Race from base'));
      assert.deepEqual(copy.custom_fields, base.custom_fields);
      assert.deepEqual(heat.custom_fields, base.custom_fields);
      for (const [key, value] of Object.entries(values)) assert.equal(loadRace(heat)[key], value, `${id} ${key}`);
      assert.equal(loadRace(heat).notes, state.notes);
      assert.deepEqual((await db.query('select custom_fields from public.race_setups where id=$1', [base.id])).rows[0].custom_fields, base.custom_fields, 'source unchanged');
      await role(owner === normal ? tester : normal);
      assert.deepEqual((await db.query('select id from public.race_setups where id=$1', [base.id])).rows, [], 'owner isolation');
      if (id === 'Winged Sprint Cars') await assert.rejects(insert({ ...save(state), user_id: normal }), /SETUP_LIBRARY_TEST_ACCOUNT_REQUIRED|SETUP_VEHICLE_LOCKED|row-level security/);
    }
  } finally { clearCachedBetaAccess(); await db.close(); }
});
