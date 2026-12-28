// Keeps a copy of the page itself, so it still opens while Job Hunter is off and can turn it on. Never keeps jobs or answers.
const SHELL = ['/', '/app.js', '/style.css', '/icon.svg', '/icon-180.png', '/manifest.webmanifest'], NAME = 'shell';
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(SHELL))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME);
    try {
      const r = await fetch(url.pathname, { signal: AbortSignal.timeout(6000) });
      if (r.ok) { e.waitUntil(cache.put(url.pathname, r.clone())); return r; }
      return r.status >= 500 && await cache.match(url.pathname) || r;
    } catch (x) { const kept = await cache.match(url.pathname); if (kept) return kept; throw x; }
  })());
});
