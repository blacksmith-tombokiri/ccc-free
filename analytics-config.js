/* Public deployment configuration. Never put a personal API key here. */
window.CCC_ANALYTICS_CONFIG = Object.freeze({ projectToken: 'phc_s2oRoMZkhcnxuiBFfvJmLQTSxKVYerGQ8XftWAdNTQcN', apiHost: 'https://us.i.posthog.com' });

/* PWA bootstrap: independent of analytics consent and game logic. */
if (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  const pwaScript = document.createElement('script');
  pwaScript.src = new URL('./pwa.js', document.currentScript.src).href;
  document.head.appendChild(pwaScript);
}
