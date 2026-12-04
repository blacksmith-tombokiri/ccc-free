/* CCC PWA foundation; no analytics or game-state changes. */
(() => {
  'use strict';
  const base = new URL('./', document.currentScript.src);
  function link(rel, file) {
    if (document.querySelector('link[rel="' + rel + '"]')) return;
    const el = document.createElement('link');
    el.rel = rel;
    el.href = new URL(file, base).href;
    document.head.appendChild(el);
  }
  link('manifest', 'manifest.webmanifest');
  link('apple-touch-icon', 'icon-180.png');
  for (const [name, content] of [['apple-mobile-web-app-capable','yes'],['apple-mobile-web-app-title','CCC']]) {
    if (document.querySelector('meta[name="' + name + '"]')) continue;
    const meta = document.createElement('meta');
    meta.name = name; meta.content = content;
    document.head.appendChild(meta);
  }
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register(new URL('sw.js', base), {scope:base.href, updateViaCache:'none'})
    .then(reg => reg.update().catch(() => {}))
    .catch(err => console.warn('CCC offline setup unavailable:', err));
})();
