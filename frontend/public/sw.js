// Service Worker for Firewatch GNSS offline gameplay and safe asset caching.
// Never caches live backend /api/ calls or SSE streams.

const CACHE_NAME = 'firewatch-gnss-v2.0'
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon-180.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  // Never intercept cross-origin CDN requests (e.g., Pyodide/map tiles) or local live backend APIs
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('/api/')) return

  // Navigation requests: network-first, fall back to cached app shell for offline gameplay
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
    )
    return
  }

  // Static JS/CSS/icons/snapshots: stale-while-revalidate so game boots instantaneously offline
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
          }
          return res
        })
        .catch(() => cached)
      return cached || networkFetch
    }),
  )
})
