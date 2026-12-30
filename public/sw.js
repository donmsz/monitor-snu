// Powłoka aplikacji działa bez sieci. Dane i tak są w przeglądarce.
const CACHE = 'rytm-snu-1'
const STATIC = ['/theme.js', '/favicon.svg', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']

/** Zapisuje stronę z jej plikami i usuwa pliki poprzedniej wersji. */
async function store(res) {
  const html = await res.clone().text()
  const assets = [...new Set(html.match(/\/assets\/[\w.-]+/g) ?? [])]
  const cache = await caches.open(CACHE)
  const have = (await cache.keys()).map((r) => new URL(r.url).pathname)
  await cache.addAll(assets.filter((a) => !have.includes(a)))
  await cache.put('/', res)
  await Promise.all(have.filter((p) => p.startsWith('/assets/') && !assets.includes(p)).map((p) => cache.delete(p)))
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(CACHE)).addAll(STATIC)
    const res = await fetch('/')
    if (!res.ok || res.redirected) throw new Error('Brak dostępu do strony')
    await store(res)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

async function page(e) {
  const net = fetch(e.request).then((res) => {
    // Przekierowania do logowania Cloudflare Access oddajemy bez zapisywania.
    if (res.ok && res.type === 'basic' && !res.redirected) e.waitUntil(store(res.clone()).catch(() => {}))
    return res
  })
  const cached = await caches.match('/')
  if (!cached) return net
  const slow = new Promise((r) => setTimeout(() => r(cached), 3000))
  return Promise.race([net.catch(() => cached), slow])
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    if (url.pathname === '/') e.respondWith(page(e))
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((c) => c ?? fetch(e.request)))
  } else if (STATIC.includes(url.pathname)) {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(url.pathname)) ?? Response.error()))
  }
})
