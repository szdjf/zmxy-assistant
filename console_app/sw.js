// PWA service worker：静态壳 network-first，API 一律不走缓存
const CACHE = 'zm-console-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/')) return; // 实时接口不缓存
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(r => {
      try { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } catch (err) {}
      return r;
    }).catch(() => caches.match(e.request))
  );
});
