const cacheName = "ficx-offline-v3";
const fallback = "/static/offline.html";
const publicFiles = [fallback, "/static/ficx-symbol.svg","/static/ficx-tab-72fc8858.png", "/static/fonts/inter.woff2"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(publicFiles)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("ficx-offline-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Keep account pages and API responses out of Cache Storage.
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(fallback, {cacheName})));
  } else if (publicFiles.includes(url.pathname) && !url.search) {
    event.respondWith(fetch(request).catch(() => caches.match(request, {cacheName})));
  }
});
