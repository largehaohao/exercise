// The build (scripts/prepare-sites-worker.mjs) replaces these two lines with
// the release's fingerprint and its complete file list.
const VERSION = 'dev'
const PRECACHE = ['/', '/manifest.webmanifest', '/favicon.svg']

const PREFIX = 'daily-training-'
const CACHE_NAME = PREFIX + VERSION

self.addEventListener('install', (event) => {
  // Everything the app needs is fetched up front, including chunks it only
  // loads on demand, so it works offline after a single visit.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Keep the previous release: a tab still running it may yet ask for
        // one of its chunks, which the server no longer has.
        const old = keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE_NAME)
        return Promise.all(old.slice(0, -1).map((key) => caches.delete(key)))
      })
      .then(() => self.clients.claim()),
  )
})

const isHtml = (response) =>
  (response.headers.get('content-type') || '').includes('text/html')

// These files are the same for everyone. Without ignoreVary, a server sending
// "Vary: Origin" makes import() miss the copy fetched at install time, because
// module requests carry an Origin header and that one did not.
const MATCH = { ignoreVary: true }

async function lookup(request) {
  const cache = await caches.open(CACHE_NAME)
  return (await cache.match(request, MATCH)) || caches.match(request, MATCH)
}

async function navigate(request) {
  try {
    const response = await fetch(request)
    if (response.ok && response.type === 'basic' && isHtml(response)) {
      const cache = await caches.open(CACHE_NAME)
      await cache.put('/', response.clone())
    }
    return response
  } catch (error) {
    const cached = await lookup('/')
    if (cached) return cached
    throw error
  }
}

async function asset(request) {
  const cached = await lookup(request)
  if (cached) return cached
  const response = await fetch(request)
  // A missing file is answered with the app's HTML; storing that under a
  // script's URL would break the app until the cache is cleared.
  if (response.ok && response.type === 'basic' && !isHtml(response)) {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(request, response.clone())
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  // Never cache API (auth/sync are per-user; Cache API matches by URL and
  // ignores Authorization unless the response sends Vary).
  if (url.pathname.startsWith('/api/')) return
  event.respondWith(request.mode === 'navigate' ? navigate(request) : asset(request))
})
