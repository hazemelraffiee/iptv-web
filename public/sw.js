// Zero-dependency service worker for IPTVibe. Caches only the static app shell
// and build assets so the app installs and opens offline-shell-fast. It must
// NEVER touch /api/* or /stream/* — those carry per-user credentials and live,
// HMAC-signed media (see shared/proxy.js). Web-standard APIs only.

// Bump this to force-evict old caches after a deploy. The _headers file serves
// sw.js with `no-cache` so clients always pick up a new version promptly.
const VERSION = 'iptvibe-v1'

// install: take over as soon as the new SW is ready, don't wait for old tabs.
self.addEventListener('install', () => self.skipWaiting())

// activate: drop any cache that isn't the current version, then control clients.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

// Same-origin static assets that are safe to cache (content-hashed or versioned).
function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.webmanifest' ||
    /\.(?:png|svg|ico|css|js|woff2?)$/.test(url.pathname)
  )
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // cross-origin → network

  // Never intercept the proxy: credentials, live streams and signed segments
  // must stream straight through (preserves range requests & the security model).
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/stream/')) return

  // Navigations → network-first, falling back to the cached app shell offline.
  // Every route serves the same index.html (see public/_redirects), so one
  // cached shell covers /, /login and /app.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req)
          const cache = await caches.open(VERSION)
          cache.put('/index.html', res.clone())
          return res
        } catch {
          return (await caches.match('/index.html')) || Response.error()
        }
      })(),
    )
    return
  }

  // Static assets → stale-while-revalidate. Content-hashed names make this safe.
  if (isStaticAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION)
        const cached = await cache.match(req)
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone())
            return res
          })
          .catch(() => null)
        return cached || (await network) || Response.error()
      })(),
    )
  }
})
