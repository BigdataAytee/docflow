/**
 * DocFlow without a connection (Rule 2).
 *
 * What everybody needs is kept at install, so the next visit opens from this
 * device whatever the network is doing. The rest is kept once it is asked for. The names in capitals below
 * are filled in by the build (`tools/offline.ts`).
 *
 * WHOLE OR NOT AT ALL. A half-kept version is a screen that opens and a button
 * that does not, so one failed file fails the install and the version already
 * here carries on.
 *
 * A NEW VERSION WAITS until every tab of the old one is closed. Swapping it
 * under an open page would pull away files that page has yet to ask for.
 */
const APP = 'docflow-app-__VERSION__'
/** Engines: megabytes, named by version, and kept across releases. */
const ENGINES = 'docflow-engines'
/** `SHARED_CACHE` in `src/web/share-target.ts`. */
const SHARED = 'docflow-shared'
const FILES = __FILES__
const ENGINE_PATHS = __ENGINE_PATHS__

/** The host answers an unknown path with the app itself, which is not a file. */
const isTheFile = (path, response) =>
  response.ok && (path === '/' || !(response.headers.get('content-type') ?? '').includes('text/html'))

const keep = async (cache, path) => {
  // A file named by its contents is the same file in every version: take the
  // copy already here rather than somebody's data allowance.
  const held = path.startsWith('/assets/') ? await caches.match(path) : undefined
  const response = held ?? (await fetch(path, { cache: 'no-cache' }))
  if (!isTheFile(path, response)) throw new Error(`could not keep ${path}`)
  await cache.put(path, response)
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP).then((cache) => Promise.all(FILES.map((path) => keep(cache, path)))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('docflow-app-') && name !== APP) await caches.delete(name)
      }
      const engines = await caches.open(ENGINES)
      for (const { url } of await engines.keys()) {
        if (!ENGINE_PATHS.some((path) => new URL(url).pathname.startsWith(path))) await engines.delete(url)
      }
      await self.clients.claim()
    })(),
  )
})

/** Pictures and files from the phone's share sheet, left where the app looks for them. */
const takeShare = async (request) => {
  const form = await request.formData()
  const cache = await caches.open(SHARED)
  let count = 0
  for (const file of form.getAll('pictures')) {
    if (typeof file === 'string') continue
    const name = `/shared/${Date.now()}-${count++}`
    await cache.put(name, new Response(file, {
      headers: { 'content-type': file.type, 'x-name': encodeURIComponent(file.name) },
    }))
  }
  return Response.redirect('/requests', 303)
}

const engine = async (request) => {
  const cache = await caches.open(ENGINES)
  const held = await cache.match(request)
  if (held !== undefined) return held
  const response = await fetch(request)
  if (isTheFile(new URL(request.url).pathname, response)) await cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  // The account's server is never answered for, nor the Worker the assistant
  // is in: an old balance served as a new one is worse than none.
  if (origin !== self.location.origin || pathname.startsWith('/api/')) return
  if (request.method === 'POST' && pathname === '/share') {
    event.respondWith(takeShare(request))
  } else if (request.method !== 'GET') {
    return
  } else if (ENGINE_PATHS.some((path) => pathname.startsWith(path))) {
    event.respondWith(engine(request))
  } else {
    const wanted = request.mode === 'navigate' ? '/' : request
    event.respondWith(
      caches.open(APP).then(async (cache) => {
        const held = await cache.match(wanted)
        if (held !== undefined) return held
        const response = await fetch(request)
        // Named by its contents, so it is right for as long as it is kept.
        if (pathname.startsWith('/assets/') && isTheFile(pathname, response)) await cache.put(request, response.clone())
        return response
      }),
    )
  }
})
