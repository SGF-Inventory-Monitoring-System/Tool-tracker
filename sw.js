/* SGF Inventory System - service worker.
 * Keeps the staff page (view.html) on the phone so it still opens with no signal.
 * It never touches the Google Apps Script requests (those are handled in the page itself)
 * and never touches the admin app (index.html), which must always be fresh. */
const CACHE = 'sgf-staff-v1';
const SHELL = ['view.html', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

// Try the network first (so updates arrive), but give up after a few seconds so weak signal still opens the page.
async function networkFirst(request, cacheKey, ms) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([fetch(request), timeout(ms)]);
    if (res && res.ok) cache.put(cacheKey, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(cacheKey, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const net = fetch(request).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    const file = url.pathname.split('/').pop();
    if (req.mode === 'navigate' && file === 'view.html') {
      event.respondWith(networkFirst(req, 'view.html', 4000));
    } else if (file === 'config.js' || file === 'manifest.webmanifest' || /^(icon-|apple-touch-)/.test(file)) {
      event.respondWith(networkFirst(req, req.url.split('?')[0], 3000));
    }
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req));
  }
});
