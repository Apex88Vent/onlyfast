// This branch-only diagnostic is never part of the release build.
import { build } from 'vite';
import react from '@vitejs/plugin-react-swc';
import { resolve } from 'node:path';
if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'beta/track-trace-wake-lock') {
  throw new Error('Only the isolated wake-lock preview may build this test.');
}
await build({
  root:resolve('wake-beta'), configFile: false, publicDir: false,
  resolve: { alias: { '@': resolve('src') } },
  plugins: [react(), {
    name: 'local-recorder-fixtures', enforce: 'pre',
    resolveId(source, importer) {
      if (source === './api' && importer?.endsWith('/TrackTraceRecorder.tsx')) return resolve('wake-beta/fixtures.ts');
    },
    transform(code, id) {
      if (id.endsWith('/useCircuitGps.ts')) {
        return "import { testGps } from '/fixtures.ts';\n" + code.replaceAll('navigator.geolocation','testGps');
      }
      if (id.endsWith('/TrackTraceRecorder.tsx')) return code.replace('samples saved on server.', 'test samples buffered locally.');
    }
  }],
  build: { outDir:resolve('dist'), emptyOutDir:true }
});
