/* Ultimate Falling Sevens service worker: cache the app shell so it plays offline.
   Bump VERSION whenever index.html changes so installed copies pick up the update. */
const VERSION = 'ufs-v11';
const FILES = ['./', 'index.html', 'tuning.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first for the page and tuning.json (so updates arrive when online), cache first for everything else
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // tuning.json: network first too, so tuning changes reach installed copies without a VERSION bump
  if (r.mode === 'navigate' || new URL(r.url).pathname.endsWith('/tuning.json')) {
    const key = r.mode === 'navigate' ? 'index.html' : 'tuning.json';
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(x => x.put(key, c)); } return res; })
      .catch(() => caches.match(key)));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r)));
});
