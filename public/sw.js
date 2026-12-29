// Keeps a copy of the page, so it opens at once while a sleeping server wakes up. Fares are never kept.
const STORE = 'fernweh-6';
const SHELL = ['/', '/app.js', '/globe.js', '/earth.jpg', '/relief.jpg', '/fonts/figtree-latin.woff2', '/airports.json', '/land.json', '/countries.json', '/vendor/d3-array.min.js', '/vendor/d3-geo.min.js', '/vendor/topojson-client.min.js'];
let asleep = 0;
const ours = r => r.ok && r.headers.get('x-app') === 'fernweh'; // not the host's own waiting page
self.addEventListener('install', e => e.waitUntil(caches.open(STORE).then(c => Promise.all(SHELL.map(async u => { const r = await fetch(u); if (!ours(r)) throw new Error(u); await c.put(u, r); }))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== STORE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  const net = fetch(e.request).then(async r => { if (ours(r)) { asleep = 0; if (u.pathname !== '/' || !u.search) await (await caches.open(STORE)).put(u.pathname, r.clone()); } return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const kept = await (await caches.open(STORE)).match(u.pathname);
    if (!kept) return net;
    if (Date.now() - asleep < 9e4) return kept;
    const r = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(ok, 3000, null))]);
    if (r && ours(r)) return r;
    asleep = Date.now(); return kept;
  })());
});
