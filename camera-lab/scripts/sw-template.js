/*
 * Camera Lab service worker. scripts/build-sw.mjs replaces the value of BUILD.
 * Cache first for the files in BUILD.files. Everything else goes to the network and is never cached.
 */
const BUILD = self.__CAMERA_LAB_BUILD__

const PREFIX = 'camera-lab-'
const CACHE = `${PREFIX}${BUILD.version}-${BUILD.headersHash}`
const FILES = new Map(BUILD.files.map((f) => [f.url, f]))
const MATCH = { ignoreVary: true }
let lastNavigation = null

async function sha256(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function tellPages(message) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const page of pages) page.postMessage(message)
}

async function hasValidCopy(cache, file) {
  const hit = await cache.match(file.url, MATCH)
  if (!hit) return false
  const body = await hit.clone().arrayBuffer()
  return (await sha256(body)) === file.sha256 ? hit : false
}

async function addFile(cache, oldCaches, file) {
  // A browser can stop a service worker during a long install. The next try keeps the finished files.
  if (await hasValidCopy(cache, file)) return
  for (const old of oldCaches) {
    const hit = await hasValidCopy(old, file)
    if (hit) return cache.put(file.url, hit)
  }
  const response = await fetch(file.url, { cache: 'no-store', credentials: 'same-origin' })
  if (!response.ok || response.redirected) throw new Error(`HTTP ${response.status}${response.redirected ? ' after a redirect' : ''}`)
  const body = await response.clone().arrayBuffer()
  if ((await sha256(body)) !== file.sha256) throw new Error('The downloaded file does not match its SHA-256')
  await cache.put(file.url, response)
}

async function install() {
  const isUpdate = Boolean(self.registration.active)
  const cache = await caches.open(CACHE)
  // The saved headers are part of a cached file. Reuse a file only if the header rules are the same.
  const names = (await caches.keys()).filter((n) => n !== CACHE && n.startsWith(PREFIX) && n.endsWith(`-${BUILD.headersHash}`))
  const oldCaches = await Promise.all(names.map((n) => caches.open(n)))
  const progress = { type: 'install-progress', isUpdate, doneFiles: 0, totalFiles: BUILD.files.length, doneBytes: 0, totalBytes: BUILD.totalBytes }
  await tellPages(progress)
  for (const file of BUILD.files) {
    try {
      await addFile(cache, oldCaches, file)
    } catch (error) {
      await tellPages({ type: 'install-failed', isUpdate, url: file.url, error: `${error.name}: ${error.message}` })
      throw error
    }
    progress.doneFiles += 1
    progress.doneBytes += file.size
    await tellPages(progress)
  }
}

async function activate() {
  const names = await caches.keys()
  await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)))
  await self.clients.claim()
}

async function respond(request, key) {
  const isNavigation = request.mode === 'navigate'
  const cache = await caches.open(CACHE)
  const hit = await cache.match(key, MATCH)
  if (isNavigation) lastNavigation = hit ? 'cache' : 'network'
  return hit ?? fetch(request)
}

self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) => event.waitUntil(activate()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  // Cloudflare Access sets its login cookie at an address below /cdn-cgi/. The cached page must not replace that answer.
  if (url.pathname.startsWith('/cdn-cgi/')) return
  if (request.mode === 'navigate' && url.searchParams.has('signin')) {
    // Cached pages never show a login page. This address goes to the network, so that a login in front of the site can answer.
    event.respondWith(fetch(request).catch(() => respond(request, '/')))
    return
  }
  const key = request.mode === 'navigate' ? '/' : url.pathname
  if (!FILES.has(key)) return
  event.respondWith(respond(request, key))
})

self.addEventListener('message', (event) => {
  const type = event.data?.type
  // Only the update button sends this. There is no automatic skipWaiting.
  if (type === 'activate-update') event.waitUntil(self.skipWaiting())
  if (type === 'describe') {
    event.ports[0]?.postMessage({ cache: CACHE, version: BUILD.version, files: BUILD.files, totalBytes: BUILD.totalBytes, lastNavigation })
  }
})
