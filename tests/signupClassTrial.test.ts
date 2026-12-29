import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getDisciplineSetupClasses } from '../src/lib/setupLibraryAccess.ts';
import { CLOSED_BETA_ACCESS } from '../src/lib/betaFeatures.ts';

test('every public signup choice has a database signup and trial case', () => {
  const sql = readFileSync(new URL('../supabase/tests/signup_class_trial.sql', import.meta.url), 'utf8');
  const matrix = sql.match(/jsonb_each\('([^']+)'::jsonb\)/);
  assert.ok(matrix);
  const cases = JSON.parse(matrix[1]);
  for (const discipline of ['dirt_oval', 'pavement_oval', 'road_course'] as const) {
    assert.deepEqual([...getDisciplineSetupClasses(discipline, CLOSED_BETA_ACCESS)].sort(),
      cases[discipline].sort(), 'Update and rerun supabase/tests/signup_class_trial.sql for ' + discipline);
  }
});
