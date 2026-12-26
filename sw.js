/* ARC Raiders Tracker PWA Service Worker */
const CACHE_NAME = "arc-raiders-pwa-v1.1.7";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/widget.css",
  "./styles/pwa.css",
  "./scripts/pwa-bridge.js",
  "./scripts/widget.js",
  "./scripts/map-tab.js",
  "./scripts/workshop-tab.js",
  "./scripts/where.js",
  "./resources/where-data.json",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./resources/icon.svg",
  "./resources/quest-catalog.js",
  "./resources/item-catalog.js",
  "./resources/map-events-catalog.js",
  "./resources/hideout-catalog.js",
  "./resources/projects-catalog.js",
  "./scripts/projects-tab.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never cache live ARC Tracker API requests so sync is always fresh
  if (url.hostname === "arctracker.io" || url.hostname.endsWith(".arctracker.io")) {
    event.respondWith(fetch(req));
    return;
  }

  // Same-origin static assets: stale-while-revalidate / cache-first
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() => cached);
        // v1.0.1: pages, CSS and JS are network-first so an installed Home Screen app
        // picks up layout fixes right away; the cache is only used when offline.
        const fresh = req.mode === "navigate" || /\.(html|css|js|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
        if (fresh) return net.then((res) => res || cached);
        return cached || net;
      })
    );
  }
});
