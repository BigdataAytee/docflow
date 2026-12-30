/**
 * Keeping the app on this device, so that it opens at once and share-to-DocFlow
 * works: `tools/offline/sw.js` does it, this starts it.
 *
 * NOTHING BIG IS FETCHED AHEAD (owner, 26 Dec 2026). What reads a picture, a
 * PDF, an iPhone's photo or a barcode comes the first time one is used, and is
 * kept from then on.
 *
 * A TAB IS NEVER CLOSED ON A PHONE, so a newer version is asked for whenever
 * somebody comes back to it, and `useNewerVersion` moves the page on to it.
 */
import { useSyncExternalStore } from 'react'

const ASK_AGAIN_MS = 60_000
/** What `tools/offline/sw.js` calls each version it keeps, the newest last. */
const APP_COPY = 'docflow-app-'

let newer = false
const watching = new Set<() => void>()
const arrived = (): void => {
  newer = true
  for (const tell of watching) tell()
}
const watch = (tell: () => void): (() => void) => {
  watching.add(tell)
  return () => watching.delete(tell)
}

/** A newer version is here, and this page is still the one before it. */
export const useNewerVersion = (): boolean => useSyncExternalStore(watch, () => newer)

/**
 * From the page's first moment. The browser looks for a newer version by itself
 * as a page opens, and that one can be here before Home is.
 */
export function listenForNewer(): void {
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  // The first one ever kept is this version, and nothing to move on to.
  let had = serviceWorker.controller !== null
  serviceWorker.addEventListener('controllerchange', () => {
    if (had) arrived()
    had = true
  })
}

/** The files a page is made of, which are named by what is in them. */
const madeOf = (page: ParentNode): string[] =>
  [...page.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')].map((each) => each.getAttribute('src') ?? each.getAttribute('href') ?? '')

/**
 * Whether the version kept here is another than the one this page was made
 * from. Being told is not enough: one that takes over before the page is
 * listening is never told of again, and the tab stayed on the old one.
 */
async function lookForNewer(kept: ServiceWorkerRegistration): Promise<void> {
  // One on its way in will say so itself, and is not whole yet.
  if (newer || navigator.serviceWorker.controller === null || kept.installing !== null || kept.waiting !== null) return
  // Read from the copy, never asked of the worker: one that is answering does not let the next one in.
  const last = (await caches.keys()).filter((name) => name.startsWith(APP_COPY)).at(-1)
  const page = last === undefined ? undefined : await (await caches.open(last)).match('/')
  if (page === undefined || kept.installing !== null) return
  const here = madeOf(document)
  if (madeOf(new DOMParser().parseFromString(await page.text(), 'text/html')).some((file) => !here.includes(file))) arrived()
}

/** One that is whole and was never let in is told again, until it is: it was left waiting for minutes. */
const TELL_AGAIN_MS = 2_000
function letIn(kept: ServiceWorkerRegistration): void {
  let telling: ReturnType<typeof setInterval> | undefined
  const tell = (): void => {
    if (kept.waiting !== null) return kept.waiting.postMessage('TAKE_OVER')
    if (kept.installing !== null) return
    clearInterval(telling)
    telling = undefined
  }
  const start = (): void => void (telling ??= setInterval(tell, TELL_AGAIN_MS))
  kept.addEventListener('updatefound', start)
  start()
}

export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  try {
    const kept = await serviceWorker.register('/sw.js')
    const look = (): void => void lookForNewer(kept).catch(() => undefined)
    look()
    letIn(kept)
    let asked = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return
      look()
      if (Date.now() - asked < ASK_AGAIN_MS) return
      asked = Date.now()
      // No connection: asked again the next time.
      kept.update().catch(() => undefined)
    })
  } catch {
    // Opened from a file, or storage is refused: the app works, online.
  }
}
