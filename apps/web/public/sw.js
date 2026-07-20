const CACHE = "hexagon-war-shell-v4";
const SHELL = [
  "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png",
  "/game-assets/mine-background-v1.png", "/game-assets/world-background-v1.png",
  "/game-assets/sprites/miner-idle-v1.png", "/game-assets/sprites/miner-walk-v1.png", "/game-assets/sprites/miner-raise-v1.png", "/game-assets/sprites/miner-impact-v1.png",
  "/world-tiles-v2/tile-forest-v2.png", "/world-tiles-v2/tile-water-v2.png", "/world-tiles-v2/tile-mountain-v2.png", "/world-tiles-v2/tile-rock-v2.png",
  "/world-tiles-v2/tile-teal-crystal-v2.png", "/world-tiles-v2/tile-gold-crystal-v2.png", "/world-tiles-v2/tile-purple-crystal-v2.png",
  "/world-tiles-v2/tile-mine-v2.png", "/world-tiles-v2/tile-tower-v2.png", "/world-tiles-v2/tile-ruins-v2.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const shellResponse = await fetch("/");
    const html = await shellResponse.clone().text();
    await cache.put("/", shellResponse);
    const buildAssets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map((match) => match[1]);
    await cache.addAll([...SHELL, ...buildAssets]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).pathname.startsWith("/api/")) return;
  event.respondWith(fetch(event.request).then((response) => {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match(event.request).then((cached) => cached ?? caches.match("/"))));
});
