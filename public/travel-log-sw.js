/* Public shell only. API responses, photos and private captures are never cached. */
const CACHE = 'travel-log-shell-v1';
const ownAsset = url => url.origin === self.location.origin && !url.search && (/^\/assets\/[\w.-]+\.(js|css|woff2)$/.test(url.pathname) || url.pathname === '/');
self.addEventListener('install', event => event.waitUntil((async () => {
  const manifest = await fetch('/.vite/manifest.json', { cache: 'reload' }).then(r => { if (!r.ok) throw Error('shell_unavailable'); return r.json(); });
  const assets = [...new Set(Object.values(manifest).flatMap(entry => [entry.file, ...(entry.css || []), ...(entry.assets || [])]).map(path => `/${path}`))].filter(path => ownAsset(new URL(path, self.location.origin)));
  await (await caches.open(CACHE)).addAll(['/', ...assets]);
})()));
self.addEventListener('activate', event => event.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('travel-log-shell-') && k !== CACHE).map(k => caches.delete(k))))])));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || !ownAsset(url)) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok && response.type === 'basic') { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy))); }
    return response;
  }).catch(async () => {
    const cached = await caches.match(request, { cacheName: CACHE });
    return cached || new Response('Offline shell unavailable', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }));
});
