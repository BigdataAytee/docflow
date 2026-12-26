/**
 * GOOGLE FIRST, THIS DEVICE WHEN IT CANNOT (the owner's decision, 23 Dec 2026).
 *
 * The pictures of enquiries are sent to be read, because Google reads
 * handwriting and answers in a second or two whatever the phone. With no key,
 * no connection, none left this month, no account, or the switch in Settings
 * off, Tesseract reads them here as it always did, and nothing is said about
 * it: how a picture was read is machinery.
 *
 * Only an enquiry's pictures. "Photograph a document" promises the picture
 * never leaves the device, and goes on keeping that.
 */
import { NotReadOnline, type PictureReader } from '../../data/pictureReader'
import { asBlob, blobOf, openPicture } from '../../web/draw'
import { inTime } from '../../web/inTime'
import type { Size } from '../../web/paint'
import { CaptureError, type TextRecognitionPort } from './port'
import { capturePorts } from './ports'

const KEY = 'docflow.readOnline'

export function readsOnline(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setReadsOnline(on: boolean): void {
  try {
    if (on) globalThis.localStorage?.removeItem(KEY)
    else globalThis.localStorage?.setItem(KEY, 'off')
  } catch {
    // Kept for this visit only.
    refusedUntil = on ? 0 : Infinity
  }
}

let reader: PictureReader | null = null
/** Not asked again before this: every photo would wait to be told the same. */
let refusedUntil = 0

export function connectReader(online: PictureReader | null): void {
  if (reader === online) return
  reader = online
  refusedUntil = 0
}
/** The owner has just answered for everybody: no waiting out what was refused before. */
export const businessReads = (on: boolean): void => {
  refusedUntil = on ? 0 : Date.now() + NOT_SOON_MS
}
export const onlineReader = (): PictureReader | null => reader

/** How long a phone waits for Google before reading it itself. */
export const ONLINE_MS = 12_000
const AFTER_A_FAILURE_MS = 60_000
const NOT_SOON_MS = 60 * 60_000
/** Below this Google was guessing, and nothing is filled in from guesses. */
const GUESSING = 0.5

export const willReadOnline = (): boolean =>
  reader !== null && readsOnline() && Date.now() >= refusedUntil && globalThis.navigator?.onLine !== false

/**
 * What is sent: a million and a half points, which is plenty for letters and a
 * couple of hundred kilobytes on somebody's data. Never narrower than a phone's
 * screen, or a long screenshot becomes a ribbon.
 */
export function sendingSize({ width, height }: Size): Size {
  const scale = Math.min(1, Math.max(Math.sqrt(1_500_000 / (width * height)), 900 / Math.min(width, height)))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

async function toSend(picture: Blob): Promise<Blob> {
  const opened = await openPicture(picture)
  try {
    const [made] = await opened.make({ from: opened.size, to: sendingSize(opened.size), type: 'image/jpeg', quality: 0.75 })
    if (made === undefined) throw new Error('no canvas')
    return asBlob(made)
  } finally {
    opened.close()
  }
}

const online: TextRecognitionPort['readImage'] = async ({ dataUrl, from, onProgress, signal }) => {
  const stop = new AbortController()
  const end = (): void => stop.abort()
  signal?.addEventListener('abort', end, { once: true })
  try {
    if (reader === null) throw new NotReadOnline('no_key')
    const picture = await toSend(from ?? blobOf(dataUrl))
    onProgress?.(0.3)
    const seen = await inTime(reader.read(picture, stop.signal), ONLINE_MS)
    onProgress?.(0.95)
    if (seen.text.trim() === '') throw new CaptureError('nothing_captured')
    return { text: seen.text, partial: false, words: seen.words, ...(seen.sure < GUESSING ? { poor: true } : {}) }
  } finally {
    // Given up on is let go of: it is somebody's data allowance.
    stop.abort()
    signal?.removeEventListener('abort', end)
  }
}

/** One reader to whoever asks, whichever of the two does it. */
export const enquiryReader: TextRecognitionPort = {
  availability: () => capturePorts().text.availability(),
  // Megabytes of engine are not woken for a picture somebody else will read.
  warm: () => {
    if (!willReadOnline()) capturePorts().text.warm?.()
  },
  async readImage(options) {
    // A second look is the device's own way of being surer. Google needs none.
    if (options.again !== true && willReadOnline()) {
      try {
        return await online(options)
      } catch (cause) {
        // It looked and there was nothing: that is an answer.
        if (cause instanceof CaptureError || options.signal?.aborted === true) throw cause
        const lasting = cause instanceof NotReadOnline && ['no_key', 'spent', 'signed_out', 'off'].includes(cause.reason)
        refusedUntil = Date.now() + (lasting ? NOT_SOON_MS : AFTER_A_FAILURE_MS)
        console.warn('Read on this device instead:', cause)
      }
    }
    return capturePorts().text.readImage(options)
  },
}
