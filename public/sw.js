const CACHE_PREFIX = "nightfall-shell-";
const CACHE_NAME = CACHE_PREFIX + "v6";

/**
 * Assets that keep their filename across releases. Their bytes can change without their URL
 * changing, so they are served network-first: cache-first would pin whichever copy a player
 * happened to load first. Models proved it - the survivor body changed bytes under the same name
 * when the clothing pass landed, and a correct build went on rendering a naked player out of the
 * cache. Textures, audio and icons are replaced the same way, so they belong here too. Anything
 * added under public/ belongs here; hashed build output under /assets/ does not, because its name
 * changes with its bytes and cache-first is right for it.
 */
const NETWORK_FIRST_PREFIXES = ["/models/", "/textures/", "/audio/", "/icons/", "/fonts/", "/wasm/", "/brand/"];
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
  // The four albedo maps are what the first frame needs to stop looking like a greybox, so they
  // are held up front. The normal, roughness and metalness maps are another 3.7 MB and cache
  // themselves the first time a level loads them; creature models are not in this list at all
  // because a real asset is tens of megabytes.
  "/textures/wall-color.jpg",
  "/textures/tiles-color.jpg",
  "/textures/concrete-color.jpg",
  "/textures/metal-color.jpg",
  // The loading screen is the first thing on screen, so its two files are held up front: without
  // them an offline boot shows the wordmark over a bare background instead of the art.
  "/brand/nightfall-loading.jpg",
  "/brand/nightfall-wordmark.svg",
  // The meshopt decoder is 24 kB and the survivor cannot load without it, so it is held up
  // front: without it the first offline run has a character-shaped hole in it.
  "/wasm/meshopt_decoder.module.js"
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

  // Files that keep their filename across releases go to the network first, with the cached
  // copy kept only as the offline fallback. The list is NETWORK_FIRST_PREFIXES at the top.
  if (NETWORK_FIRST_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || Response.error())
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
