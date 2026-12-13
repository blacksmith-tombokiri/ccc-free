/* CCC only. Increment RELEASE for every deployed game/asset change. */
'use strict';
const RELEASE = '1.0-pwa.6';
const BASE = new URL(self.registration.scope);
const PREFIX = 'ccc-free:' + BASE.pathname + ':';
const CACHE = PREFIX + RELEASE;
const url = path => new URL(path, BASE).href;
const ASSETS = [
  'index.html', 'analytics-config.js', 'analytics.js', 'terms.html',
  'favicon.svg', 'manifest.webmanifest', 'pwa.js',
  'icon-192.png', 'icon-512.png', 'icon-180.png',
  "assets/images/entrance-background.webp",
  "assets/images/avatars-amber.webp",
  "assets/images/avatars-diamond.webp",
  "assets/images/avatars-emerald.webp",
  "assets/images/avatars-jade.webp",
  "assets/images/avatars-mask.svg",
  "assets/images/avatars-onyx.webp",
  "assets/images/avatars-opal.webp",
  "assets/images/avatars-ruby.webp",
  "assets/images/avatars-sapphire.webp",
  "assets/images/avatars-topaz.webp",
  "assets/images/profiles-amber.webp",
  "assets/images/profiles-diamond.webp",
  "assets/images/profiles-emerald.webp",
  "assets/images/profiles-jade.webp",
  "assets/images/profiles-onyx.webp",
  "assets/images/profiles-opal.webp",
  "assets/images/profiles-ruby.webp",
  "assets/images/profiles-sapphire.webp",
  "assets/images/profiles-topaz.webp",
  "assets/images/cards-2c.svg",
  "assets/images/cards-2d.svg",
  "assets/images/cards-2h.svg",
  "assets/images/cards-2s.svg",
  "assets/images/cards-3c.svg",
  "assets/images/cards-3d.svg",
  "assets/images/cards-3h.svg",
  "assets/images/cards-3s.svg",
  "assets/images/cards-4c.svg",
  "assets/images/cards-4d.svg",
  "assets/images/cards-4h.svg",
  "assets/images/cards-4s.svg",
  "assets/images/cards-5c.svg",
  "assets/images/cards-5d.svg",
  "assets/images/cards-5h.svg",
  "assets/images/cards-5s.svg",
  "assets/images/cards-6c.svg",
  "assets/images/cards-6d.svg",
  "assets/images/cards-6h.svg",
  "assets/images/cards-6s.svg",
  "assets/images/cards-7c.svg",
  "assets/images/cards-7d.svg",
  "assets/images/cards-7h.svg",
  "assets/images/cards-7s.svg",
  "assets/images/cards-8c.svg",
  "assets/images/cards-8d.svg",
  "assets/images/cards-8h.svg",
  "assets/images/cards-8s.svg",
  "assets/images/cards-9c.svg",
  "assets/images/cards-9d.svg",
  "assets/images/cards-9h.svg",
  "assets/images/cards-9s.svg",
  "assets/images/cards-Ac.svg",
  "assets/images/cards-Ad.svg",
  "assets/images/cards-Ah.svg",
  "assets/images/cards-As.svg",
  "assets/images/cards-Jc.svg",
  "assets/images/cards-Jd.svg",
  "assets/images/cards-Jh.svg",
  "assets/images/cards-Js.svg",
  "assets/images/cards-Kc.svg",
  "assets/images/cards-Kd.svg",
  "assets/images/cards-Kh.svg",
  "assets/images/cards-Ks.svg",
  "assets/images/cards-Qc.svg",
  "assets/images/cards-Qd.svg",
  "assets/images/cards-Qh.svg",
  "assets/images/cards-Qs.svg",
  "assets/images/cards-Tc.svg",
  "assets/images/cards-Td.svg",
  "assets/images/cards-Th.svg",
  "assets/images/cards-Ts.svg",
  "assets/images/cards-back.svg",
  "assets/images/cards-empty.svg",
  "assets/images/chips-1.svg",
  "assets/images/chips-100.svg",
  "assets/images/chips-1000.svg",
  "assets/images/chips-10000.svg",
  "assets/images/chips-25.svg",
  "assets/images/chips-5.svg",
  "assets/images/chips-500.svg",
  "assets/images/chips-5000.svg",
  "assets/images/markers-dealer.svg",
  "assets/images/table-midnight-blue.svg",
  "assets/images/lounge-background.webp",
  "assets/fonts/cormorant-normal.woff2",
  "assets/fonts/cormorant-italic.woff2",
  "assets/fonts/jost-normal.woff2",
  "assets/fonts/jost-italic.woff2",
  "assets/audio/bgm/entrance.bin",
  "assets/audio/bgm/play1.bin",
  "assets/audio/bgm/play2.bin",
  "assets/audio/bgm/result.bin",
  "assets/audio/se/deal.ogg",
  "assets/audio/se/flip.ogg",
  "assets/audio/se/discard.ogg",
  "assets/audio/se/check.ogg",
  "assets/audio/se/bet.ogg",
  "assets/audio/se/allin.ogg",
  "assets/audio/se/pot.ogg",
  "assets/audio/se/scoop.ogg",
  "assets/audio/se/select.ogg",
  "assets/audio/se/confirm.ogg",
  "assets/audio/se/back.ogg",
  "assets/audio/se/turn.ogg",
  "assets/audio/se/blind.ogg",
  "assets/audio/se/eliminated.ogg",
  "assets/audio/se/clear.ogg",
  "assets/audio/se/complete.ogg",
  "assets/audio/se/over.ogg",
  "assets/audio/se/champion.ogg",
  "assets/audio/se/achievement.ogg"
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
