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

const ASK_AGAIN_MS = 10 * 60_000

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

export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  try {
    const kept = await serviceWorker.register('/sw.js')
    let asked = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - asked < ASK_AGAIN_MS) return
      asked = Date.now()
      // No connection: asked again the next time.
      kept.update().catch(() => undefined)
    })
  } catch {
    // Opened from a file, or storage is refused: the app works, online.
  }
}
