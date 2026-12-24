import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { archiveAuthFixture, asRole, seedArchiveUser } from './helpers/archive2027.mjs';
import { bootstrap2027Sequence, TESTING_PROJECT_REF } from '../scripts/prepare-2027-bootstrap.mjs';
import { raceSeasonName, readSchedulePages, type RaceSeason } from '../src/lib/raceSeasons.ts';

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('season migration and archive preserve owned events, results, setups and Track Trace', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(archiveAuthFixture);
    const { entries } = await bootstrap2027Sequence(TESTING_PROJECT_REF);
    const migration = entries.find(entry => entry.source.endsWith('_add_schedule_seasons.sql'));
    assert.ok(migration);
    for (const entry of entries.filter(entry => entry !== migration)) {
      await db.exec(entry.sql
        .replace(/^create extension if not exists pgcrypto(?: with schema extensions)?;\r?$/gmi, '')
        .replace(/^create extension if not exists pg_cron with schema pg_catalog;\r?$/gmi, ''));
    }
    await seedArchiveUser(db, owner, 'pro');
    await seedArchiveUser(db, other, 'pro');
    for (const file of ['phase1c-api-hardening.sql', 'track-trace.sql', 'phase2-archives.sql', 'track-trace-history-access.sql']) {
      await db.exec(await readFile(new URL(`../supabase/testing-2027/${file}`, import.meta.url), 'utf8'));
    }

    const { rows: before } = await db.query<{ id: string }>(`
      insert into public.race_schedule (user_id, race_date, race_end_date, track, race_class, finishing_position, updated_at)
      values
        ($1, '2024-05-01', '2024-05-02', 'Main Track', 'Dwarf Cars', '3', '2024-05-03'),
        ($1, '2025-05-01', null, 'Canceled Track', 'Dwarf Cars', 'Canceled', '2025-05-02'),
        ($1, '2025-05-03', null, 'Future Track', 'Dwarf Cars', 'TBD', '2025-05-03')
      returning id`, [owner]);
    const historicalRows = (await db.query('select to_jsonb(r) as event from public.race_schedule r order by race_date')).rows;
    const setup = (await db.query<{ id: string }>(`
      insert into public.race_setups (user_id, race_schedule_id, setup_type, setup_name, race_class, notes, timing_data)
      values ($1, $2, 'main', 'Main setup', 'Dwarf Cars', 'Keep the original note',
        '{"starting_position":6,"finishing_position":3,"fastest_lap_time":"18.123"}') returning id`, [owner, before[0].id])).rows[0];
    const trace = (await db.query<{ id: string }>(`
      insert into public.onlylaps_timing_sessions (user_id,name) values ($1,'Review session') returning id`, [owner])).rows[0];
    await db.query(`insert into public.onlyfast_onlylaps_session_links (user_id,onlyfast_session_id,onlylaps_session_id)
      values ($1,$2,$3)`, [owner, setup.id, trace.id]);

    await db.exec(migration.sql);
    assert.deepEqual((await db.query('select to_jsonb(r) - \'season_id\' as event from public.race_schedule r order by race_date')).rows,
      historicalRows);
    await asRole(db, 'authenticated', owner);
    const seasons = async () => (await db.query<RaceSeason>('select * from public.race_seasons order by season_year,year_sequence')).rows;
    const [initial] = await seasons();
    assert.equal(initial.season_year, 2025);
    assert.equal(initial.archived_at, null);
    assert.equal((await db.query('select distinct season_id from public.race_schedule')).rows.length, 1);

    await asRole(db, 'authenticated', other);
    assert.deepEqual(await seasons(), []);
    assert.deepEqual((await db.query('select * from public.race_schedule')).rows, []);
    await assert.rejects(db.query('select public.archive_race_season($1)', [initial.id]), /unavailable/);
    const otherSeason = (await db.query<{ id: string }>('select public.ensure_race_season() as id')).rows[0].id;
    await assert.rejects(db.query("update public.race_seasons set archived_at = now() where id = $1", [otherSeason]), /permission denied/);
    await assert.rejects(db.query("insert into public.race_schedule (user_id, season_id, race_date, track) values ($1,$2,current_date,'Wrong season')",
      [other, initial.id]), /archived or unavailable/);

    // Force the second write to fail to exercise transaction rollback.
    await asRole(db, 'postgres');
    await db.exec(`create function schedule_private.reject_fixture_insert() returns trigger language plpgsql
      as $$ begin raise exception 'fixture insert failed'; end; $$;
      create trigger reject_fixture_insert before insert on public.race_seasons
      for each row execute function schedule_private.reject_fixture_insert();`);
    await asRole(db, 'authenticated', owner);
    await assert.rejects(db.query('select public.archive_race_season($1)', [initial.id]), /fixture insert failed/);
    assert.deepEqual(await seasons(), [initial]);
    await asRole(db, 'postgres');
    await db.exec('drop trigger reject_fixture_insert on public.race_seasons;');
    await asRole(db, 'authenticated', owner);

    await db.query('select public.archive_race_season($1)', [initial.id]);
    await db.query('select public.archive_race_season($1)', [initial.id]);
    const after = await seasons();
    assert.equal(after.length, 2);
    const next = after.find(season => !season.archived_at)!;
    const archived = after.find(season => season.id === initial.id)!;
    assert.ok(archived.archived_at);
    assert.deepEqual((await db.query(`select r.id from public.race_schedule r join public.race_seasons s
      on (r.user_id,r.season_id) = (s.user_id,s.id) where s.archived_at is null`)).rows, []);
    for (const sql of ['update public.race_schedule set finishing_position=\'1\' where id=$1',
      'delete from public.race_schedule where id=$1']) {
      await assert.rejects(db.query(sql, [before[0].id]), /archived or unavailable/);
    }
    await assert.rejects(db.query("insert into public.race_schedule (user_id, season_id, race_date, track) values ($1,$2,current_date,'Stale season')",
      [owner, initial.id]), /archived or unavailable/);

    const history = (await db.query(`select r.id, r.finishing_position, u.notes, u.timing_data, l.onlylaps_session_id
      from public.race_schedule r join public.race_setups u on u.race_schedule_id=r.id
      join public.onlyfast_onlylaps_session_links l on l.onlyfast_session_id=u.id`)).rows;
    assert.deepEqual(history, [{
      id: before[0].id, finishing_position: '3', notes: 'Keep the original note',
      timing_data: { starting_position: 6, finishing_position: 3, fastest_lap_time: '18.123' },
      onlylaps_session_id: trace.id,
    }]);
    const traceSessions = (await db.query<{ history: { id: string }[] }>('select public.list_track_trace_sessions($1) as history', [setup.id])).rows[0].history;
    assert.equal(traceSessions[0]?.id, trace.id);
    await db.query("update public.race_setups set timing_data=timing_data || '{\"finishing_position\":2}' where id=$1", [setup.id]);
    assert.equal((await db.query<{ position: string }>("select timing_data->>'finishing_position' as position from public.race_setups where id=$1", [setup.id])).rows[0].position, '2');

    // Recurring series can reuse dates from archived events. Legacy writers still get the active season.
    const series = '11111111-1111-4111-8111-111111111111';
    const seriesArgs = [series, 'New series', 'Main Track', null, 'Dwarf Cars', '2024-05-01', '2024-05-08', 1, next.id];
    const createSeries = 'select public.create_recurring_race_series($1,$2,$3,$4,$5,$6,$7,$8,$9) as count';
    assert.equal((await db.query<{ count: number }>(createSeries, seriesArgs)).rows[0].count, 2);
    assert.equal((await db.query<{ count: number }>(createSeries, seriesArgs)).rows[0].count, 2);
    const { rows: newEvents } = await db.query("insert into public.race_schedule (user_id,race_date,track) values ($1,current_date,'New track') returning season_id", [owner]);
    assert.deepEqual(newEvents, [{ season_id: next.id }]);
    await db.query('select public.archive_race_season($1)', [next.id]);
    const newest = (await seasons()).find(season => !season.archived_at)!;
    assert.equal(newest.season_year, next.season_year);
    assert.equal(newest.year_sequence, next.year_sequence + 1);
    assert.notEqual(raceSeasonName(newest), raceSeasonName(next));
    assert.equal((await db.query<{ count: number }>(createSeries, seriesArgs)).rows[0].count, 2);

    await asRole(db, 'anon');
    await assert.rejects(db.query('select * from public.race_seasons'), /permission denied/);
    await assert.rejects(db.query('select public.ensure_race_season()'), /permission denied/);
    await asRole(db, 'authenticated', owner);
    assert.equal((await seasons()).length, 3);
    assert.equal((await db.query('select * from public.race_schedule')).rows.length, 6);
  } finally {
    await db.close();
  }
});

test('schedule pagination retains active and archived events beyond the first API page', async () => {
  const entries = Array.from({ length: 1004 }, (_, index) => ({ id: index }));
  assert.deepEqual(await readSchedulePages((from, to) => Promise.resolve(entries.slice(from, to + 1))), entries);
});
