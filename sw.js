// Network first, so people online always get the latest rents. The cache is for offline use.
const CACHE = 'perth-suburbs-0b1d0b61f5';
const FILES = ["./","app.css","app.js","data.json","ea.css","fonts/montserrat-cyrillic-wght-normal.woff2","fonts/montserrat-latin-wght-normal.woff2","fonts/open-sans-cyrillic-wght-normal.woff2","fonts/open-sans-latin-wght-normal.woff2","icon-192.png","icon-512.png","icon-maskable-512.png","icon.svg","index.html","manifest.json","match.js","places.json","theme.js","vault.js"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  // Other E2A apps share this address, so only remove this app's old caches.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('perth-suburbs-') && k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
