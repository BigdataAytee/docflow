/**
 * SCREENSHOTS SHARED INTO DOCFLOW.
 *
 * Open the customer's email, screenshot it, Share, DocFlow. Once the app is on
 * the home screen the browser lists it in the share sheet (`share_target` in
 * the manifest) and posts the pictures to it; the service worker puts them in
 * a cache, and this collects them.
 *
 * COLLECTED, NOT PUSHED: the share can land before the app has started, so the
 * picture waits until the inbox asks for it.
 *
 * HANDED OVER ONCE. Each is removed from the cache as it is taken, so a reload
 * cannot turn one share into two records.
 */

/** Written by the service worker, read here. */
export const SHARED_CACHE = 'docflow-shared'

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })

async function takeShared(): Promise<string[]> {
  if (!('caches' in globalThis) || !(await caches.has(SHARED_CACHE))) return []
  const cache = await caches.open(SHARED_CACHE)
  const images: string[] = []
  for (const request of await cache.keys()) {
    const held = await cache.match(request)
    if (held !== undefined) images.push(await dataUrlOf(await held.blob()))
    await cache.delete(request)
  }
  return images
}

/** Waiting here between the plugin answering and the inbox mounting. */
let queued: string[] = []

/*
 * Who to tell when something lands.
 *
 * The inbox drains on mount, which covers a share that STARTED the app. A
 * share that arrives while the inbox is already open would otherwise sit in
 * the queue forever — navigating to a route you are already on remounts
 * nothing — so arrivals are announced as well as parked.
 */
const listeners = new Set<() => void>()

/** Tell whoever is listening that the queue has something in it. */
const announce = (): void => {
  for (const listener of listeners) listener()
}

export function onShared(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Asks the phone for anything shared since last time.
 *
 * Returns how many arrived, so a caller can decide to go to the inbox. Off a
 * phone — and on one where the plugin is older than this call — the answer is
 * none, which is the right answer rather than an error: a browser has no
 * share sheet to have been used.
 */
export async function pollShared(): Promise<number> {
  try {
    const images = (await takeShared()).filter((image) => image.startsWith('data:image/'))
    if (images.length === 0) return 0
    queued = [...queued, ...images]
    announce()
    return images.length
  } catch {
    return 0
  }
}

/** How many pictures are waiting to become requests. */
export const sharedCount = (): number => queued.length

/**
 * ONE picture, handed over once.
 *
 * One at a time because each may ask something, and because the duplicate
 * check on the second has to see the record the first one made. The inbox
 * comes back for the next when it has finished with this one; it used to be
 * told straight away, and two copies of a screenshot shared together were
 * both read before either was saved.
 */
export function takeOneShared(): string | undefined {
  const [first, ...rest] = queued
  if (first === undefined) return undefined
  queued = rest
  return first
}

/** For tests and for the share route itself: pretend a share arrived. */
export function queueShared(dataUrl: string): void {
  queued = [...queued, dataUrl]
  announce()
}
