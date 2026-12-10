/* Public shell only. No API, private originals or query-bearing URLs. */
const SHELL = null;
const CACHE = `travel-log-shell-${SHELL?.version || 'unconfigured'}`;
const ownAsset = url => url.origin === self.location.origin && !url.search && (/^\/assets\/[\w.-]+\.(js|css|woff2)$/.test(url.pathname) || url.pathname === '/');
self.addEventListener('install', event => event.waitUntil((async () => {
  if (!SHELL) throw Error('shell_unconfigured');
  const cache = await caches.open(CACHE);
  try {
    const assets = SHELL.assets.filter(path => ownAsset(new URL(path, self.location.origin)));
    await cache.addAll(assets);
    // Embed this build's public HTML: a later release must never overwrite its fallback.
    await cache.put('/', new Response(SHELL.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('travel-log-shell-') && k !== CACHE).map(k => caches.delete(k))))])));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || !ownAsset(url)) return;
  const fallback = async () => (await caches.match(url.pathname, { cacheName: CACHE })) || new Response('Offline shell unavailable', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  if (request.mode === 'navigate') { event.respondWith(fetch(request).catch(fallback)); return; }
  event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then(cached => cached || fetch(request)));
});
