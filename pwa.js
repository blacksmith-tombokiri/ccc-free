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

  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('css/pwa.css', base).href;
  document.head.appendChild(style);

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
