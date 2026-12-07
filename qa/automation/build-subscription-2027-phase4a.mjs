// Build and serve actual Phase 4A screens with labelled local fixtures. Never a deployment.
import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
const root = process.cwd(), out = path.resolve('tmp/phase4a/preview');
await mkdir(out, { recursive: true });
const fixture = path.resolve('qa/previews/subscription-2027/fixtures.ts');
const targets = new Set(['lib/supabase', 'lib/subscription', 'lib/paymentVisibility', 'lib/activeClass', 'lib/analytics', 'lib/nativeAds', 'hooks/useBetaFeatures']);
const unused = new Set(['components/NativeSubscriptionControls', 'components/MembershipPaidAction', 'components/TestSubscriptionGate']);
const result = await build({ entryPoints: ['qa/previews/subscription-2027/Preview.tsx'], outdir: out, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', jsx: 'automatic', minify: true, metafile: true,
  alias: { '@': path.join(root, 'src') }, define: { 'import.meta.env.ONLYFAST_2027_PREVIEW': 'true', 'import.meta.env.DEV': 'false', 'import.meta.env.ONLYFAST_2027_APP': 'true', 'import.meta.env.ONLYFAST_2027_NATIVE_QA_PLATFORM': '""', 'import.meta.env.ONLYFAST_2027_NATIVE_QA_ORIGIN': '""', 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'phase4a-local-only', setup(b) { b.onResolve({ filter: /.*/ }, args => {
    if (args.importer === fixture) return;
    const candidate = args.path.startsWith('@/') ? args.path.slice(2) : path.relative(path.join(root, 'src'), path.resolve(path.dirname(args.importer), args.path)).replaceAll('\\', '/').replace(/\.tsx?$/, '');
    if (targets.has(candidate)) return { path: fixture };
    if (unused.has(candidate)) return { path: 'unused', namespace: 'fixture' };
    if (candidate === 'components/AnalyticsPrivacyControl' || candidate === 'components/AuthModal') return { path: 'null', namespace: 'fixture' };
  }); b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === 'null' ? 'export default function Placeholder(){return null}' : 'export default function Legacy(){throw Error("Legacy billing controls must not mount in 2027")}', loader: 'js' })); } }], logLevel: 'silent' });
if (Object.keys(result.metafile.inputs).some(p => /src\/lib\/(supabase|nativePurchases)\.ts$/.test(p))) throw Error('Real backend/native purchase code entered the fixture bundle');
await writeFile('tmp/phase4a/preview-metafile.json', JSON.stringify(result.metafile));
const assets = 'tmp/phase4a/app-build/assets';
const css = (await Promise.all((await readdir(assets)).filter(p => p.endsWith('.css')).map(p => readFile(path.join(assets, p), 'utf8')))).join('\n').replace(/@import\s*(?:url\()?["'][^"']*["']\)?[^;]*;/g, '');
await writeFile(path.join(out, 'ui.css'), css);
await writeFile(path.join(out, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';connect-src 'none';img-src 'self' data:;font-src 'self' data:"><title>OnlyFast 2027 subscriptions · local synthetic review</title><link rel="stylesheet" href="/ui.css"></head><body><div id="root"></div><script type="module" src="/Preview.js"></script></body></html>`);
console.log('Actual 2027 subscription screens packaged with labelled synthetic fixtures.');
if (process.argv.includes('--serve')) {
  const publicRoot = path.resolve('public');
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const name = decodeURIComponent(url.pathname);
    const target = path.resolve(out, '.' + name), publicFile = path.resolve(publicRoot, '.' + name);
    const extension = path.extname(name);
    try {
      let data;
      if (extension) {
        if (target.startsWith(out + path.sep)) data = await readFile(target).catch(() => null);
        if (!data && publicFile.startsWith(publicRoot + path.sep)) data = await readFile(publicFile);
        if (!data) throw Error('Not found');
      } else data = await readFile(path.join(out, 'index.html'));
      res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' })[extension] || 'text/html');
      res.end(data);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  server.listen(4214, '127.0.0.1', () => console.log('Local preview: http://127.0.0.1:4214/upgrade'));
}
