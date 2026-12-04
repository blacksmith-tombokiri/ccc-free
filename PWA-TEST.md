# CCC PWA foundation (development)
- Installable standalone web app, using existing HOME and game UI. Orientation remains unrestricted.
- The service worker pre-caches the complete versioned game shell. First visit must be online; subsequent offline startup requires successful installation.
- No auto-reload or skipWaiting. A new service worker waits until all controlled CCC windows/tabs close.
- **Release rule:** increment RELEASE in sw.js whenever any app-shell asset changes (including index.html). Deploy all assets together. Do not use force activation mid-game.
- No PostHog consent, event, or save logic changes. Analytics remains network-dependent; offline event persistence and launch-mode attribution are a later step. External analytics traffic is never handled by the service worker.
- The original index.html is unchanged; pwa.js is bootstrapped after analytics-config.js (even without consent). Manifest and Apple metadata are inserted dynamically. If installability checks on target browsers fail, move these tags and the deferred pwa.js reference directly into index.html and remove the bootstrap from analytics-config.js.
- Icon PNGs derive from favicon.svg.
## Test checklist (HTTPS preview or localhost)
1. Load online; verify manifest, correct name and 192/512 icons, scope and service worker status in DevTools Application. Confirm all shell files are cached.
2. Install from Chrome/Edge desktop and Android Chrome; add to Home Screen in iOS Safari. Verify standalone launch and icon.
3. Close and reopen offline, play all nine variants, test sound, terms, save and restore. Initial installation requires an online connection.
4. Verify analytics opt-out never sends events; opt-in online still sends existing events. Confirm offline game play works even if SDK fails to load.
5. Deploy a test version with incremented RELEASE; keep a game window open, check that new worker waits and no automatic reload occurs. Close all CCC windows and reopen; verify new cache. Other GitHub Pages apps must remain untouched.
6. Check Safari browser and standalone storage; use existing EXPORT/IMPORT DATA if necessary.
