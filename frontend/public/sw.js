/* Enku Made PWA Service Worker
 * Security & correctness policy:
 * - Never cache /api/v1/*, auth, cart, checkout, account, seller, or admin routes.
 * - Cache immutable Next.js static assets & PWA icons for fast repeat loads on 3G/4G.
 * - Use network-first for public storefront pages and serve /offline when disconnected.
 */

const CACHE_NAME = "enqu-made-pwa-v4";
const OFFLINE_URL = "/offline";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/images/hero-crafts.jpg",
  "/images/enqu-made-logo.jpg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

const BYPASS_PREFIXES = [
  "/api/",
  "/admin",
  "/seller",
  "/account",
  "/checkout",
  "/cart",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
];

function shouldBypassCache(pathname) {
  return BYPASS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(prefix)
  );
}

function isHashedNextAsset(pathname) {
  if (!pathname.startsWith("/_next/static/")) return false;
  if (pathname.startsWith("/_next/static/development/") || pathname.includes("webpack-hmr")) {
    return false;
  }
  return /[.-][0-9a-f]{8,}\./i.test(pathname);
}

function isStaticAsset(pathname) {
  return (
    isHashedNextAsset(pathname) ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/images/") ||
    pathname === "/manifest.webmanifest"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never serve cached responses for API calls, auth, cart, checkout, or role workspaces
  if (shouldBypassCache(url.pathname)) {
    if (request.mode === "navigate") {
      event.respondWith(
        fetch(request).catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const fallback = await cache.match(OFFLINE_URL);
          return fallback || new Response("Offline", { status: 503, statusText: "Offline" });
        })
      );
    }
    return;
  }

  // Immutable static build chunks and PWA icons: cache-first
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              const copy = response.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // Public storefront document navigations: network-first with offline shell fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const cache = await caches.open(CACHE_NAME);
          const fallback = await cache.match(OFFLINE_URL);
          return fallback || new Response("Offline", { status: 503, statusText: "Offline" });
        })
    );
  }
});
