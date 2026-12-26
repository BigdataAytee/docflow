/**
 * Keeping the app on this device (Rule 2): `tools/offline/sw.js` does it, this
 * starts it.
 *
 * THE READERS ARE FETCHED AHEAD, once, a while after the app has opened. Scanning
 * for the first time at a gate with no signal is exactly when it is needed. Not
 * on a connection somebody has asked to be careful with: then it comes the
 * first time they scan.
 */

import { nativeReader } from './barcode'
import { CODE_FILE, CODE_PATH, HEIC_FILES, HEIC_PATH, PDF_FILES, PDF_PATH, READ_PATH } from './engine-paths'

const QUIET_MS = 10_000

/** The one build of the engine Tesseract will pick on this processor. */
async function readerFiles(): Promise<string[]> {
  const { relaxedSimd, simd } = await import('wasm-feature-detect')
  const kind = (await relaxedSimd()) ? 'relaxedsimd-lstm' : (await simd()) ? 'simd-lstm' : 'lstm'
  return ['worker.min.js', 'eng.traineddata.gz', `tesseract-core-${kind}.wasm.js`]
}

async function keepReader(): Promise<void> {
  const { connection } = navigator as { connection?: { saveData?: boolean } }
  if (connection?.saveData === true) return
  for (const file of await readerFiles()) await fetch(`${READ_PATH}${file}`)
  for (const file of PDF_FILES) await fetch(`${PDF_PATH}${file}`)
  for (const file of HEIC_FILES) await fetch(`${HEIC_PATH}${file}`)
  if ((await nativeReader()) === undefined) await fetch(CODE_PATH + CODE_FILE)
}

export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    setTimeout(() => void keepReader().catch(() => undefined), QUIET_MS)
  } catch {
    // Opened from a file, or storage is refused: the app works, online.
  }
}
