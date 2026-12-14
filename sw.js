/* CCC only. Increment RELEASE for every deployed game/asset change. */
'use strict';
const RELEASE = '1.0-pwa.12';
const BASE = new URL(self.registration.scope);
const PREFIX = 'ccc-free:' + BASE.pathname + ':';
const CACHE = PREFIX + RELEASE;
const url = path => new URL(path, BASE).href;
const ASSETS = [
  'index.html', 'analytics-config.js', 'analytics.js', 'terms.html',
  'favicon.svg', 'manifest.webmanifest', 'pwa.js',
  'icon-192.png', 'icon-512.png', 'icon-180.png',
  'game.mjs',
  'engine/equity-foundation.mjs',
  'engine/game-balance.mjs',
  'engine/game-variant-config.mjs',
  'engine/hand-runner.mjs',
  'engine/poker-core.mjs',
  'engine/pot-normalization.mjs',
  'engine/session-manager.mjs',
  'engine/session-rng.mjs',
  'engine/session-save.mjs',
  'engine/session-seating.mjs',
  'engine/session-stats.mjs',
  'engine/session-variant-selector.mjs',
  'cpu/big-o-policy.mjs',
  'cpu/contextual-range-policy.mjs',
  'cpu/cpu-brain.mjs',
  'cpu/cpu-character-catalog.mjs',
  'cpu/cpu-profile-manager.mjs',
  'cpu/discard-policy.mjs',
  'cpu/double-board-policy-v0.10.mjs',
  'cpu/double-board-policy.mjs',
  'cpu/five-card-policy.mjs',
  'cpu/irish-policy.mjs',
  'cpu/nlh-policy.mjs',
  'cpu/opponent-range.mjs',
  'cpu/plo-policy.mjs',
  'cpu/range-candidate.mjs',
  'cpu/stack-pressure-policy.mjs',
  'ui/app-update.mjs',
  'ui/basic-actions.mjs',
  'ui/bet-controller.mjs',
  'ui/card-renderer.mjs',
  'ui/cpu-profile-controller.mjs',
  'ui/cpu-profile-renderer.mjs',
  'ui/discard-controller.mjs',
  'ui/equity-worker.mjs',
  'ui/guide-content.mjs',
  'ui/guide-controller.mjs',
  'ui/hand-history.mjs',
  'ui/hand-log.mjs',
  'ui/guide-renderer.mjs',
  'ui/quick-guide-content.mjs',
  'ui/quick-guide-renderer.mjs',
  'ui/quick-guide-controller.mjs',
  'ui/interaction-guard.mjs',
  'ui/live-app.mjs',
  'ui/menu-save.mjs',
  'ui/play-controller.mjs',
  'ui/player-records.mjs',
  'ui/career-stats.mjs',
  'ui/presentation-controller.mjs',
  'ui/public-equity.mjs',
  'ui/resources.mjs',
  'ui/result-renderer.mjs',
  'ui/save-repository.mjs',
  'ui/session-display.mjs',
  'ui/sound-engine.mjs',
  'ui/table-renderer.mjs',
  'css/artwork.css',
  'css/base.css',
  'css/details.css',
  'css/effects.css',
  'css/fonts.css',
  'css/menus.css',
  'css/mobile-pages.css',
  'css/mobile-table.css',
  'css/pwa.css',
  'css/responsive.css',
  'css/results.css',
  'css/seats-profiles.css',
  'css/settings.css',
  'css/showdown.css',
  'css/quick-guide.css',
  'css/sound-home.css',
  'css/table.css',
  'css/theme.css',
  'assets/audio/bgm/entrance.enc',
  'assets/audio/bgm/play1.enc',
  'assets/audio/bgm/play2.enc',
  'assets/audio/bgm/result.enc',
  'assets/audio/jingles/achievement.ogg',
  'assets/audio/jingles/champion.ogg',
  'assets/audio/jingles/clear.ogg',
  'assets/audio/jingles/complete.ogg',
  'assets/audio/jingles/over.ogg',
  'assets/audio/se/allin.ogg',
  'assets/audio/se/back.ogg',
  'assets/audio/se/bet.ogg',
  'assets/audio/se/blind.ogg',
  'assets/audio/se/check.ogg',
  'assets/audio/se/confirm.ogg',
  'assets/audio/se/deal.ogg',
  'assets/audio/se/discard.ogg',
  'assets/audio/se/eliminated.ogg',
  'assets/audio/se/flip.ogg',
  'assets/audio/se/pot.ogg',
  'assets/audio/se/scoop.ogg',
  'assets/audio/se/select.ogg',
  'assets/audio/se/turn.ogg',
  'assets/avatars/amber.webp',
  'assets/avatars/diamond.webp',
  'assets/avatars/emerald.webp',
  'assets/avatars/jade.webp',
  'assets/avatars/mask.svg',
  'assets/avatars/onyx.webp',
  'assets/avatars/opal.webp',
  'assets/avatars/ruby.webp',
  'assets/avatars/sapphire.webp',
  'assets/avatars/topaz.webp',
  'assets/backgrounds/club.webp',
  'assets/backgrounds/night-lounge.webp',
  'assets/cards/2c.svg',
  'assets/cards/2d.svg',
  'assets/cards/2h.svg',
  'assets/cards/2s.svg',
  'assets/cards/3c.svg',
  'assets/cards/3d.svg',
  'assets/cards/3h.svg',
  'assets/cards/3s.svg',
  'assets/cards/4c.svg',
  'assets/cards/4d.svg',
  'assets/cards/4h.svg',
  'assets/cards/4s.svg',
  'assets/cards/5c.svg',
  'assets/cards/5d.svg',
  'assets/cards/5h.svg',
  'assets/cards/5s.svg',
  'assets/cards/6c.svg',
  'assets/cards/6d.svg',
  'assets/cards/6h.svg',
  'assets/cards/6s.svg',
  'assets/cards/7c.svg',
  'assets/cards/7d.svg',
  'assets/cards/7h.svg',
  'assets/cards/7s.svg',
  'assets/cards/8c.svg',
  'assets/cards/8d.svg',
  'assets/cards/8h.svg',
  'assets/cards/8s.svg',
  'assets/cards/9c.svg',
  'assets/cards/9d.svg',
  'assets/cards/9h.svg',
  'assets/cards/9s.svg',
  'assets/cards/Ac.svg',
  'assets/cards/Ad.svg',
  'assets/cards/Ah.svg',
  'assets/cards/As.svg',
  'assets/cards/Jc.svg',
  'assets/cards/Jd.svg',
  'assets/cards/Jh.svg',
  'assets/cards/Js.svg',
  'assets/cards/Kc.svg',
  'assets/cards/Kd.svg',
  'assets/cards/Kh.svg',
  'assets/cards/Ks.svg',
  'assets/cards/Qc.svg',
  'assets/cards/Qd.svg',
  'assets/cards/Qh.svg',
  'assets/cards/Qs.svg',
  'assets/cards/Tc.svg',
  'assets/cards/Td.svg',
  'assets/cards/Th.svg',
  'assets/cards/Ts.svg',
  'assets/cards/back.svg',
  'assets/cards/empty.svg',
  'assets/chips/1.svg',
  'assets/chips/100.svg',
  'assets/chips/1000.svg',
  'assets/chips/10000.svg',
  'assets/chips/25.svg',
  'assets/chips/5.svg',
  'assets/chips/500.svg',
  'assets/chips/5000.svg',
  'assets/fonts/cormorant-italic.woff2',
  'assets/fonts/cormorant.woff2',
  'assets/fonts/jost-italic.woff2',
  'assets/fonts/jost.woff2',
  'assets/markers/dealer.svg',
  'assets/profiles/amber.webp',
  'assets/profiles/diamond.webp',
  'assets/profiles/emerald.webp',
  'assets/profiles/jade.webp',
  'assets/profiles/onyx.webp',
  'assets/profiles/opal.webp',
  'assets/profiles/ruby.webp',
  'assets/profiles/sapphire.webp',
  'assets/profiles/topaz.webp',
  'assets/table/midnight-blue.svg'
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
  // No automatic skipWaiting: let open game windows finish before activating.
});
// Only the explicit HOME update can request activation. Other CCC clients must close.
self.addEventListener('message', event => {
  const port=event.ports[0], source=event.source, data=event.data;
  if(!port||!source?.id||!source.url?.startsWith(BASE.href))return;
  if(data?.type==='CCC_GET_RELEASE'){port.postMessage({release:RELEASE});return;}
  if(data?.type!=='CCC_ACTIVATE_UPDATE'||data.release!==RELEASE)return;
  event.waitUntil((async()=>{
    try{
      const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
      const own=windows.filter(client=>client.url.startsWith(BASE.href));
      if(own.length!==1||own[0].id!==source.id){port.postMessage({ok:false,reason:'other-clients'});return;}
      await self.skipWaiting();
      port.postMessage({ok:true});
    }catch{port.postMessage({ok:false,reason:'activation-failed'});}
  })());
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
