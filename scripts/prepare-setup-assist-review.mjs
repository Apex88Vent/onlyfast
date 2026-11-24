// Review material only. Does not commit, switch branches, push, deploy, read
// credentials or alter a remote. Never packages whole dirty application files.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSetupAssistSchemas, schemaArtifact } from './prepare-setup-assist-schemas.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tracked = [
  'src/components/HandlingFeedback.tsx', 'supabase/functions/get-suggestions/index.ts',
  'supabase/functions/_shared/setup-assist-response.ts', 'tests/setupAssistTrackUpdates.test.ts', 'tests/usageAuthorization.test.ts',
];
const added = [
  'src/lib/setupAssistSchemas.ts', 'scripts/prepare-setup-assist-schemas.mjs', 'scripts/prepare-setup-assist-review.mjs',
  'supabase/functions/_shared/setup-assist-input.ts', 'supabase/functions/_shared/setup-assist-schema-types.ts',
  'supabase/functions/_shared/setup-assist-schemas.generated.ts', 'tests/setupAssistDataAccuracy.test.ts',
  'tests/setupAssistInputHarness.ts', 'docs/SETUP_ASSIST_STAGE1.md',
];
const digest = text => createHash('sha256').update(text).digest('hex');

const output = path.join(root, 'tmp', `setup-assist-stage1-${new Date().toISOString().replace(/[:.]/g, '-')}`);
await mkdir(output, { recursive: true });
const artifact = (await readFile(schemaArtifact, 'utf8')).replace(/\r\n/g, '\n');
if (artifact !== renderSetupAssistSchemas()) throw new Error('Regenerate the Setup Assist schema artifact before preparing the review.');
// The task began here. A concurrent user commit can include part of this work;
// deriving the review diff from moving HEAD would silently omit those changes.
const base = '0568dadbe8c30457058eb7c7ef1984e2a08a9abe';
let patch = execFileSync('git', ['diff', '--no-ext-diff', '--binary', base, '--', ...tracked], { cwd: root, encoding: 'utf8', maxBuffer: 5_000_000 });
const manifest = [];
for (const file of [...tracked, ...added]) {
  const text = (await readFile(path.join(root, file), 'utf8')).replace(/\r\n/g, '\n');
  manifest.push({ path: file, sha256: digest(text), mode: tracked.includes(file) ? 'tracked diff' : 'new file' });
  if (added.includes(file)) {
    const lines = text.trimEnd().split('\n');
    patch += `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(line => '+' + line).join('\n')}\n`;
  }
}
// SetupDashboard contains pre-existing dirt refinement work. Package only the
// one Stage 1 prop; never include its other edits in this handoff.
const dashboard = await readFile(path.join(root, 'src/components/SetupDashboard.tsx'), 'utf8');
if (!/setupData=\{currentSetup\}\s+customFields=\{customFields\}/.test(dashboard)) throw new Error('Missing Setup Assist custom-field prop.');
const dashboardLines = dashboard.replace(/\r\n/g, '\n').split('\n');
const propIndex = dashboardLines.findIndex((line, index) => line.trim() === 'customFields={customFields}' && dashboardLines[index - 1]?.trim() === 'setupData={currentSetup}');
const context = dashboardLines.slice(propIndex - 3, propIndex + 4);
patch += 'diff --git a/src/components/SetupDashboard.tsx b/src/components/SetupDashboard.tsx\n'
  + '--- a/src/components/SetupDashboard.tsx\n+++ b/src/components/SetupDashboard.tsx\n'
  + `@@ -${propIndex - 2},6 +${propIndex - 2},7 @@\n`
  + context.map((line, index) => (index === 3 ? '+' : ' ') + line).join('\n') + '\n';
manifest.push({ path: 'src/components/SetupDashboard.tsx', mode: 'single prop hunk only' });
await writeFile(path.join(output, 'stage1.patch'), patch);
await writeFile(path.join(output, 'manifest.json'), JSON.stringify({ base, target: 'existing OnlyFast preview workflow; never production',
  requires: 'Reconcile the separately maintained dirt schemas and the destination 2027 auth/Track Trace code before regenerating metadata. This is a review patch, not an unattended deployment.',
  files: manifest, patch_sha256: digest(patch) }, null, 2) + '\n');
console.log(output);
