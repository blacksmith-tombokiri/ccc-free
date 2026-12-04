/* CCC only. Increment RELEASE for every deployed game/asset change. */
'use strict';
const RELEASE = '1.0-pwa.1';
const BASE = new URL(self.registration.scope);
const PREFIX = 'ccc-free:' + BASE.pathname + ':';
const CACHE = PREFIX + RELEASE;
const url = path => new URL(path, BASE).href;
const ASSETS = [
  'index.html', 'analytics-config.js', 'analytics.js', 'terms.html',
  'favicon.svg', 'manifest.webmanifest', 'pwa.js',
  'icon-192.png', 'icon-512.png', 'icon-180.png'
];
const KNOWN = new Set(ASSETS.map(url));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await cache.addAll(ASSETS.map(path => new Request(url(path), {cache:'reload'})));
    } catch (err) {
      await caches.delete(CACHE);
      throw err;
    }
  })());
  // No skipWaiting: let open game windows finish before activating.
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const target = new URL(request.url);
  if (request.method !== 'GET' || target.origin !== BASE.origin || !target.pathname.startsWith(BASE.pathname)) return;
  // Only the versioned app shell is intercepted. PostHog and external links are not.
  const canonical = new URL(target.pathname, BASE.origin).href;
  let key;
  if (request.mode === 'navigate' && (canonical === BASE.href || canonical === url('index.html'))) key = url('index.html');
  else if (KNOWN.has(canonical) && (!target.search || request.mode === 'navigate')) key = canonical;
  else return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(key)) || fetch(request);
  })());
});
