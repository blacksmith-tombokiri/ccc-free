// Optional direct-open package. The published game and tests require no build tools.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const out = resolve('build/portable');
mkdirSync(out, { recursive: true });
for (const file of [
  'LICENSE',
  'THIRD-PARTY-LICENSES.md',
  'terms.html',
  'favicon.svg',
  'analytics-config.js',
  'analytics.js',
  'css',
]) {
  cpSync(file, join(out, file), { recursive: true });
}
for (const dir of readdirSync('assets')) {
  if (!['audio', 'fonts'].includes(dir))
    cpSync('assets/' + dir, join(out, 'assets', dir), { recursive: true });
}
// file: origins cannot reliably fetch external audio or load cross-origin fonts.
// Preserve the original ciphertext and IVs. Decoding still requires in-game consent.
const binary = (path) => readFileSync(path).toString('base64');
const fonts = readFileSync('css/fonts.css', 'utf8').replace(
  /url\(\.\.\/(assets\/fonts\/[^)]+)\)/g,
  (_, path) => 'url(data:font/woff2;base64,' + binary(path) + ')',
);
writeFileSync(join(out, 'css/fonts.css'), fonts);
const audio = {};
for (const dir of readdirSync('assets/audio')) {
  for (const name of readdirSync(join('assets/audio', dir))) {
    const path = 'assets/audio/' + dir + '/' + name;
    audio['../' + path] = binary(path);
  }
}
const options = { bundle: true, format: 'iife', platform: 'browser', target: 'es2022' };
const worker = await build({ ...options, entryPoints: ['ui/equity-worker.mjs'], write: false });
const resources = `
  const audio = ${JSON.stringify(audio)};
  export async function readAudio(path) {
    return Uint8Array.from(atob(audio[path]), x => x.charCodeAt(0)).buffer;
  }
  export function createEquityWorker() {
    const url = URL.createObjectURL(new Blob([${JSON.stringify(worker.outputFiles[0].text)}], {type:'text/javascript'}));
    try { return new Worker(url); } finally { URL.revokeObjectURL(url); }
  }`;
await build({
  ...options,
  entryPoints: ['ui/live-app.mjs'],
  outfile: join(out, 'local.js'),
  plugins: [
    {
      name: 'file-resources',
      setup(builder) {
        builder.onLoad({ filter: /[\\/]ui[\\/]resources\.mjs$/ }, () => ({ contents: resources }));
      },
    },
  ],
});
const html = readFileSync('index.html', 'utf8').replace(
  '<script type="module" src="ui/live-app.mjs"></script>',
  '<script defer src="local.js"></script>',
);
if (!html.includes('src="local.js"')) throw Error('Missing app entry');
writeFileSync(join(out, 'index.html'), html);
