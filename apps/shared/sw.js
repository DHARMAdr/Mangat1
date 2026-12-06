/* MangaFlow APP service worker (Android app only; the website uses its own sw.js).
   WHY: lets the app run NEWER core files that were downloaded from GitHub, while the files built into the app stay as the safe fallback.
   HOW: for every request to a core file of this app, look in the cache "mf-live" first (filled by live-update.js); if the file is not there, the normal built-in file is used.
   IMPROVE: add a version check so a broken download can never be served. */
const LIVE = 'mf-live';
self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;            // other sites (manga, servers) are never touched
  e.respondWith(caches.open(LIVE).then(c => c.match(u.origin + u.pathname)).then(hit => hit || fetch(r)));   // ?v=NN is ignored on purpose
});
