/**
 * Keeping the app on this device, so that it opens at once and share-to-DocFlow
 * works: `tools/offline/sw.js` does it, this starts it.
 *
 * NOTHING BIG IS FETCHED AHEAD (owner, 26 Dec 2026). What reads a picture, a
 * PDF, an iPhone's photo or a barcode comes the first time one is used, and is
 * kept from then on.
 */
export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/sw.js')
  } catch {
    // Opened from a file, or storage is refused: the app works, online.
  }
}
