// Prima la rete (così gli aggiornamenti arrivano), senza rete usa la copia salvata.
const CACHE = "dieta-v15";
const FILES = ["./", "index.html", "style.css", "foods.js", "core.js", "ai.js", "app.js", "features.js", "exercises.js", "gym.js", "exercises-en.json", "exercises-it.json", "zxing.js", "manifest.webmanifest", "aero-bg.webp", "rosa-bg.webp", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
