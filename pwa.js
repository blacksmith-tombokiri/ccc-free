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

  // Match poker-size 5:7 on the common HOME mark, without altering letter shapes.
  function fitHomeCards() {
    const mark = document.querySelector('#home .ccc-classic-mark');
    if (!mark) return;
    const cards = Array.from(mark.querySelectorAll('g[transform]')).filter(g =>
      g.querySelector('rect[width="82"][height="104"]') && g.querySelector('.ccc-classic-letter'));
    if (cards.length !== 3) return;
    const width = 104 * 5 / 7, inset = (82 - width) / 2;
    for (const card of cards) {
      const rects = card.querySelectorAll('rect');
      const corners = card.querySelector('path');
      rects[0].setAttribute('x', inset);
      rects[0].setAttribute('width', width);
      rects[1].setAttribute('x', inset + 6);
      rects[1].setAttribute('width', width - 12);
      const left = 12 + inset, right = 70 - inset;
      corners.setAttribute('d', 'M'+left+' 13h18M'+left+' 13v10M'+right+' 13h-18M'+right+' 13v10M'+left+' 91h18M'+left+' 91v-10M'+right+' 91h-18M'+right+' 91v-10');
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fitHomeCards, {once:true});
  else fitHomeCards();

  // Compact the settled Double Board result on short landscape screens.
  const showdownStyle = document.createElement('style');
  showdownStyle.id = 'ccc-double-board-showdown-compact';
  showdownStyle.textContent = `
@media (orientation:landscape) and (max-width:1000px) and (max-height:540px){
  /* Settled double-board only; keep early cues and live betting untouched. */
  .live-app #live.settled:has(#table .double-board) #table .poker-table.double-board{
    row-gap:1px;
    --board-card:clamp(20px,6.6dvh,28px);
    --board-plate-width:22px;--board-plate-height:25px;--board-plate-font:17px;--board-plate-gap:5px;
  }
  .live-app #live.settled:has(#table .double-board) #table .table-center{gap:1px;padding-top:0}
  .live-app #live.settled:has(#table .double-board) #table .poker-seat{padding-block:2px;row-gap:1px}
  .live-app #live.settled:has(#table .double-board) #table .seat-left-top,
  .live-app #live.settled:has(#table .double-board) #table .seat-right-top,
  .live-app #live.settled:has(#table .double-board) #table .seat-left-bottom,
  .live-app #live.settled:has(#table .double-board) #table .seat-right-bottom{margin-block:0}
  .live-app #live.settled:has(#table .double-board) #table .pot{gap:2px}
  .live-app #live.settled:has(#table .double-board) #table .pot strong{font-size:17px}
  .live-app #live.settled:has(#table .double-board) #table .street{font-size:9px;line-height:1.05}
  .live-app:has(#live:not([hidden]).settled #table .double-board) #live.settled:has(#result:not([hidden]) .hand-winner-banner) #actions:has(>.waiting:only-child){
    min-height:0;align-items:center;padding:0;margin:0;line-height:1.1
  }
  .live-app #live.settled:has(#table .double-board):has(#result:not([hidden]) .hand-winner-banner) #actions>.waiting:only-child{font-size:11px;line-height:1.1}
  .live-app #live.settled:has(#table .double-board):has(#result:not([hidden]) .hand-winner-banner):has(#actions>.waiting:only-child) #progress{display:none}
  .live-app #live.settled:has(#table .double-board):has(#result:not([hidden]) .hand-winner-banner) #result{margin-top:1px}
  .live-app #live.settled:has(#table .double-board) #result .hand-winner-banner{
    display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:2px 7px;padding:3px 6px
  }
  .live-app #live.settled:has(#table .double-board) #result .hand-winner-banner h2{font-size:clamp(11px,1.9vw,15px);line-height:1.1;margin:0}
  .live-app #live.settled:has(#table .double-board) #result .hand-winner-banner p,
  .live-app #live.settled:has(#table .double-board) #result .winner-kicker{font-size:10px;line-height:1.1;margin:0}
  .live-app #live.settled:has(#table .double-board) #result .fx-scoop-list{grid-column:1/-1;margin:0;gap:2px}
}
@media (orientation:landscape) and (max-width:1000px) and (max-height:350px){
  .live-app #live.settled:has(#table .double-board) #table .poker-table.double-board{--board-card:20px;--hero-card:24px}
}
`;
  document.head.appendChild(showdownStyle);

  // HOME-only install entry. Never prompt automatically or touch saved games.
  if (window.isSecureContext) {
    const standalone = window.matchMedia('(display-mode: standalone)');
    const minimal = window.matchMedia('(display-mode: minimal-ui)');
    const fullscreen = window.matchMedia('(display-mode: fullscreen)');
    const isApp = () => navigator.standalone === true || standalone.matches ||
      minimal.matches || fullscreen.matches;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const safari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
    const macSafari = !ios && /Macintosh/.test(ua) && safari &&
      Number((ua.match(/Version\/(\d+)/) || [0, 0])[1]) >= 17;
    let deferred = null, installed = false, busy = false;
    let button = null, dialog = null, message = null;
    function refresh() {
      if (!button) return;
      button.hidden = installed || isApp() || (!deferred && !ios && !macSafari);
      button.disabled = busy;
      if (button.hidden && dialog && dialog.open) dialog.close();
    }
    window.addEventListener('beforeinstallprompt', event => {
      if (installed || isApp()) return;
      event.preventDefault();
      deferred = event;
      refresh();
    });
    window.addEventListener('appinstalled', () => {
      installed = true;
      deferred = null;
      refresh();
    });
    for (const query of [standalone, minimal, fullscreen]) {
      if (query.addEventListener) query.addEventListener('change', refresh);
      else if (query.addListener) query.addListener(refresh);
    }
    function showGuide() {
      if (!dialog || dialog.open) return;
      message.textContent = ios
        ? 'SafariでCCCを開き、共有メニューから「ホーム画面に追加」を選択してください。「Webアプリとして開く」が表示される場合はオンにして、「追加」をタップします。'
        : 'Safariの「ファイル」メニューから「Dockに追加」を選択してください。';
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else window.alert(message.textContent);
    }
    async function installClick() {
      if (installed || isApp() || busy) return;
      if (!deferred) { showGuide(); return; }
      const event = deferred;
      deferred = null;
      busy = true;
      refresh();
      try {
        // prompt() must run within this user gesture and can be used only once.
        await event.prompt();
        const choice = await event.userChoice;
        if (choice && choice.outcome === 'accepted') installed = true;
      } catch (err) {
        console.warn('CCC install prompt unavailable:', err);
      } finally {
        busy = false;
        refresh();
      }
    }
    function mountInstallEntry() {
      const footer = document.querySelector('#home .home-footer');
      if (!footer || document.getElementById('ccc-install-app')) return;
      const style = document.createElement('style');
      style.textContent = `
        #home #ccc-install-app{justify-self:center;min-height:36px;padding:6px 18px;
          border:1px solid #b99b62;border-radius:6px;background:#101820;color:#e5ca8a;
          font-size:13px;letter-spacing:.07em;cursor:pointer}
        #home #ccc-install-app[hidden]{display:none!important}
        #home #ccc-install-app:focus-visible,#ccc-install-guide button:focus-visible{outline:2px solid #e5ca8a;outline-offset:3px}
        #ccc-install-guide{width:min(420px,calc(100% - 32px));max-height:calc(100% - 32px);
          overflow:auto;background:#202c38;color:#f4f8fc;border:1px solid #b99b62;
          border-radius:12px;padding:20px;font:inherit;box-sizing:border-box}
        #ccc-install-guide::backdrop{background:#07121ecc}
        #ccc-install-guide h2{margin:0 0 12px;color:#e5ca8a;font-size:20px;letter-spacing:.07em}
        #ccc-install-guide p{line-height:1.7;margin:0 0 14px}
        #ccc-install-guide button{background:#2b4359;color:#fff;border:1px solid #536b80;
          border-radius:6px;padding:8px 16px;min-height:40px;font:inherit;cursor:pointer}
        @media(max-height:600px) and (orientation:landscape){#home #ccc-install-app{min-height:30px;padding:4px 12px;font-size:11px}}
      `;
      document.head.appendChild(style);
      button = document.createElement('button');
      button.type = 'button';
      button.id = 'ccc-install-app';
      button.textContent = 'INSTALL APP';
      button.hidden = true;
      button.addEventListener('click', installClick);
      footer.appendChild(button);

      dialog = document.createElement('dialog');
      dialog.id = 'ccc-install-guide';
      dialog.setAttribute('aria-labelledby', 'ccc-install-guide-title');
      const title = document.createElement('h2');
      title.id = 'ccc-install-guide-title';
      title.textContent = 'INSTALL APP';
      message = document.createElement('p');
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '閉じる';
      close.addEventListener('click', () => dialog.close());
      dialog.append(title, message, close);
      dialog.addEventListener('close', () => {
        if (!button.hidden) button.focus();
      });
      document.body.appendChild(dialog);
      refresh();
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountInstallEntry, {once:true});
    } else {
      mountInstallEntry();
    }
  }

  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register(new URL('sw.js', base), {scope:base.href, updateViaCache:'none'})
    .then(reg => reg.update().catch(() => {}))
    .catch(err => console.warn('CCC offline setup unavailable:', err));
})();
