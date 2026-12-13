import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const files = (folder) =>
  readdirSync(new URL(folder, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)).split(sep).join('/'));

test('engine and CPU have no UI dependency, engine has no CPU implementation import', () => {
  for (const file of [...files('engine'), ...files('cpu')]) {
    for (const [, path] of read(file).matchAll(/\b(?:from|import)\s*['"]([^'"]+)['"]/g)) {
      const target = new URL(path, new URL(file, root));
      const allowed = file.startsWith('engine/') ? ['engine/'] : ['engine/', 'cpu/'];
      assert.ok(
        allowed.some((dir) => target.href.startsWith(new URL(dir, root).href)),
        file + ' -> ' + path,
      );
    }
  }
});

test('PWA pre-cache covers the complete split game, including lazy assets and worker', () => {
  const self = { registration: { scope: 'https://example.org/ccc-free/' }, addEventListener() {} };
  const shell = runInNewContext(read('sw.js') + '\nASSETS', { self, URL });
  const expected = [
    'index.html',
    'terms.html',
    'analytics-config.js',
    'analytics.js',
    'pwa.js',
    'favicon.svg',
    'manifest.webmanifest',
    'icon-180.png',
    'icon-192.png',
    'icon-512.png',
    'game.mjs',
    ...['css', 'engine', 'cpu', 'ui', 'assets'].flatMap(files),
  ];
  assert.deepEqual([...shell].sort(), expected.sort());
  assert.doesNotMatch(read('index.html'), /<style\b|<script>|;base64,/i);
  for (const file of files('css')) {
    for (const [, asset] of read(file).matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) {
      const url = new URL(asset, new URL(file, root));
      assert.ok(shell.includes(url.pathname.slice(root.pathname.length)), file + ' -> ' + asset);
    }
  }
});
