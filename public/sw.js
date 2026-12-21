const CACHE_PREFIX = "nightfall-shell-";
const CACHE_NAME = CACHE_PREFIX + "v3";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/nightfall-icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  // The Arabic UI face is referenced from the stylesheet, not from index.html, so it is
  // not picked up by the built-asset scan below. Without this the first offline run has
  // to fall back to whatever Arabic face the device happens to ship.
  "/fonts/noto-sans-arabic.woff2",
  // Every wall, floor and prop texture is small and always used, so it is worth holding
  // up front. Creature models are NOT in this list: they are tens of megabytes each once
  // real assets replace the procedural ones, and the fetch handler below caches each one
  // the first time a level loads it.
  "/textures/concrete-color.jpg",
  "/textures/concrete-normal.jpg",
  "/textures/metal-color.jpg",
  "/textures/metal-normal.jpg",
  "/textures/tiles-color.jpg",
  "/textures/tiles-normal.jpg"
];

/**
 * Cache the production JS/CSS entrypoints as part of installation.
 * The first page load happens before this worker controls the page, so relying
 * on runtime caching alone would leave that first bundle unavailable offline.
 */
async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL);

  const index = await cache.match("/index.html");
  if (!index) throw new Error("NIGHTFALL: app shell could not be cached.");

  const html = await index.text();
  const assetUrls = new Set();
  const references = html.matchAll(/(?:src|href)\s*=\s*["'](\/assets\/[^"']+)["']/gi);
  for (const match of references) {
    const asset = new URL(match[1], self.location.origin);
    if (asset.origin === self.location.origin && /\.(?:m?js|css)$/i.test(asset.pathname)) {
      assetUrls.add(asset.href);
    }
  }

  if (assetUrls.size > 0) await cache.addAll([...assetUrls]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    precacheAppShell().then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match("/index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
