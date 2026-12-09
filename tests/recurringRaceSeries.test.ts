import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { getRecurringRaceDates } from '../src/lib/recurringRaceSeries.ts';
import { buildScheduleFinishSyncDecision } from '../src/lib/scheduleFinishingPosition.ts';
import { stagingSequence } from '../scripts/prepare-staging-database.mjs';

const exampleDates = ['2027-03-13', '2027-03-27', '2027-04-10', '2027-04-24', '2027-05-08', '2027-05-22'];

function previewDates(start: string, end: string, weeks: number) {
  const preview = getRecurringRaceDates(start, end, weeks);
  assert.ok(preview.dateAt, preview.error);
  return Array.from({ length: preview.count }, (_, index) => preview.dateAt(index));
}

test('race series previews calendar dates across months, years, leap days and DST changes', () => {
  assert.deepEqual(previewDates('2027-03-13', '2027-05-22', 2), exampleDates);
  assert.deepEqual(previewDates('2027-03-13', '2027-05-21', 2), exampleDates.slice(0, -1));
  assert.deepEqual(previewDates('2027-03-13', '2027-03-13', 12), ['2027-03-13']);
  assert.deepEqual(previewDates('2027-10-31', '2027-11-14', 1), ['2027-10-31', '2027-11-07', '2027-11-14']);
  assert.deepEqual(previewDates('2027-12-28', '2028-02-29', 3), ['2027-12-28', '2028-01-18', '2028-02-08', '2028-02-29']);
});

test('race series rejects invalid calendar dates, ranges and recurrence intervals', () => {
  for (const start of ['', '2027-02-29', '2027-13-01', '0000-01-01', '2027-3-03']) {
    assert.match(getRecurringRaceDates(start, '2027-05-22', 2).error, /valid series start/);
  }
  assert.match(getRecurringRaceDates('2027-03-13', '', 2).error, /valid series end/);
  assert.match(getRecurringRaceDates('2027-03-13', '2027-03-12', 2).error, /before the start/);
  for (const weeks of [0, 13, 2.5, NaN]) {
    assert.match(getRecurringRaceDates('2027-03-13', '2027-05-22', weeks).error, /1 to 12 weeks/);
  }
});

test('recurring schedule migration keeps individual race ownership, links and results', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = randomUUID();
  const otherOwner = randomUUID();
  const carClass = 'Dwarf Cars';
  const seriesId = randomUUID();
  const signIn = async (id: string, role = 'authenticated') => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec(`set role ${role}`);
  };
  const createSeries = async (
    id: string, track = 'Barona Speedway', start = '2027-03-13', end = '2027-05-22', weeks = 2, selectedClass = carClass,
  ) => (await db.query<{ count: number }>(
    'select public.create_recurring_race_series($1,$2,$3,$4,$5,$6,$7,$8) as count',
    [id, 'Barona Championship Series', track, 'SoCal Dwarf Cars', selectedClass, start, end, weeks],
  )).rows[0].count;
  const listSeries = async (id: string) => (await db.query<{
    id: string; user_id: string; date: string; race_name: string; race_class: string; track: string;
    organization: string; finishing_position: string; race_end_date: null;
  }>(`select *, race_date::text as date from public.race_schedule
      where recurring_series_id = $1 order by race_date`, [id])).rows;

  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema extensions; create schema cron;
    create table auth.users(id uuid primary key, email text, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('sub', auth.uid()) $$;
    create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;
    grant usage on schema auth, public to anon, authenticated, service_role;`);

  const { entries } = await stagingSequence();
  const migrationIndex = entries.findIndex(entry => entry.source.endsWith('add_recurring_race_series.sql'));
  assert.ok(migrationIndex > 0);
  const migration = entries[migrationIndex];
  for (const entry of entries.slice(0, migrationIndex)) {
    await db.exec(entry.sql.toString('utf8').replace(/^create extension if not exists (?:pgcrypto|pg_cron)(?: with schema \w+)?;\r?$/gmi, ''));
  }
  for (const name of ['20261105090932_phase1_membership_and_sharing.sql', '20261105090937_phase1_setup_and_usage_authorization.sql']) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const id of [owner, otherOwner]) {
    await db.query('insert into auth.users(id,email) values ($1,$2)', [id, `${id}@example.invalid`]);
    await db.query(`insert into public.user_subscriptions(user_id, plan, status, active_race_class)
      values ($1, 'free', 'active', $2)`, [id, carClass]);
  }

  const legacyInsert = `insert into public.race_schedule (user_id, race_date, race_end_date, track, organization, finishing_position)
    values ($1, $2, $3, $4, $5, $6) returning id`;
  await signIn(owner);
  const legacy = (await db.query(legacyInsert, [owner, '2027-06-05', '2027-06-06', 'Legacy Speedway', 'Legacy Org', '1st'])).rows[0];
  await db.exec('reset role');
  await db.exec(migration.sql.toString('utf8'));
  await db.exec(`alter table public.race_schedule add check (track <> 'Atomic Speedway' or race_date <> '2027-03-27')`);
  await signIn(owner);

  await t.test('all twelve database intervals match the client preview', async () => {
    for (let weeks = 1; weeks <= 12; weeks++) {
      const id = randomUUID();
      const dates = previewDates('2027-02-28', '2028-02-29', weeks);
      assert.equal(await createSeries(id, `Track ${weeks}`, '2027-02-28', '2028-02-29', weeks), dates.length);
      assert.deepEqual((await listSeries(id)).map(row => row.date), dates);
    }
  });

  await t.test('retry uses the same series, and a conflicting race or failed insert leaves no partial rows', async () => {
    assert.equal(await createSeries(seriesId), 6);
    const rows = await listSeries(seriesId);
    assert.equal(await createSeries(seriesId), 6);
    assert.deepEqual(await listSeries(seriesId), rows);
    assert.deepEqual(rows.map(row => row.date), exampleDates);
    assert.equal(new Set(rows.map(row => row.id)).size, 6);
    assert.ok(rows.every(row => row.id !== seriesId && row.user_id === owner && row.race_class === carClass &&
      row.race_name === 'Barona Championship Series' && row.track === 'Barona Speedway' &&
      row.organization === 'SoCal Dwarf Cars' && row.finishing_position === 'TBD' && row.race_end_date === null));
    const conflictId = randomUUID();
    await assert.rejects(createSeries(conflictId, ' BARONA Speedway ', '2027-03-06', '2027-04-03', 1), /already scheduled for 2027-03-13/);
    assert.deepEqual(await listSeries(conflictId), []);
    const failedId = randomUUID();
    await assert.rejects(createSeries(failedId, 'Atomic Speedway'), /check constraint/);
    assert.deepEqual(await listSeries(failedId), []);
  });

  await t.test('ownership, class authorization, validation and legacy single-race saves still work', async () => {
    await assert.rejects(createSeries(randomUUID(), 'Different Track', '2027-05-22', '2027-03-13'), /valid series dates/);
    await assert.rejects(createSeries(randomUUID(), 'Different Track', '2027-03-13', '2027-05-22', 13), /1 to 12 weeks/);
    await assert.rejects(createSeries(randomUUID(), 'Different Track', '2027-03-13', '2027-05-22', 2, 'Winged Sprint'), /available car class/);
    await signIn('', 'anon');
    await assert.rejects(createSeries(randomUUID()), /permission denied/);
    await signIn(otherOwner);
    assert.deepEqual(await listSeries(seriesId), []);
    assert.equal(await createSeries(randomUUID()), 6, 'another account can schedule the same track and dates');
    await assert.rejects(db.query(legacyInsert, [owner, '2027-07-10', null, 'Foreign Track', null, 'TBD']), /row-level security/);
    await signIn(owner);
    const single = (await db.query(legacyInsert, [owner, '2027-07-10', null, 'Solo Speedway', null, 'TBD'])).rows[0];
    const { rows } = await db.query(`select track, race_end_date::text, finishing_position, race_name, recurring_series_id
      from public.race_schedule where id in ($1,$2) order by race_date`, [legacy.id, single.id]);
    assert.deepEqual(rows, [
      { track: 'Legacy Speedway', race_end_date: '2027-06-06', finishing_position: '1st', race_name: null, recurring_series_id: null },
      { track: 'Solo Speedway', race_end_date: null, finishing_position: 'TBD', race_name: null, recurring_series_id: null },
    ]);
  });

  await t.test('each occurrence links its own Main setup and finishing result', async () => {
    const series = await listSeries(seriesId);
    const saveMain = async (race: typeof series[number], timing: { finishing_position: number } | null) =>
      (await db.query<{ race_schedule_id: string; race_weekend_id: string; timing_data: typeof timing }>(`
        insert into public.race_setups (user_id, setup_name, race_date, track_name, race_class, setup_type, race_schedule_id, timing_data)
        values ($1, $2, $3, $4, $5, 'main', $6, $7) returning race_schedule_id, race_weekend_id, timing_data`,
        [owner, race.race_name, race.date, race.track, race.race_class, race.id, timing],
      )).rows[0];
    const first = await saveMain(series[0], { finishing_position: 2 });
    const second = await saveMain(series[1], null);
    assert.equal(first.race_schedule_id, series[0].id);
    assert.equal(second.race_schedule_id, series[1].id);
    assert.ok(first.race_weekend_id && second.race_weekend_id);
    assert.notEqual(first.race_weekend_id, second.race_weekend_id);
    assert.equal(second.timing_data, null);
    const finish = buildScheduleFinishSyncDecision('main', first.timing_data, first.race_schedule_id);
    assert.equal(finish.status, 'ready');
    await db.query('update public.race_schedule set finishing_position = $1 where id = $2 and user_id = $3',
      [finish.finishingPosition, finish.raceScheduleId, owner]);
    assert.deepEqual((await listSeries(seriesId)).map(row => row.finishing_position), ['2', 'TBD', 'TBD', 'TBD', 'TBD', 'TBD']);
  });
});
