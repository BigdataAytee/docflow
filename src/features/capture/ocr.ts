/**
 * Reading a picture, in this browser (§N).
 *
 * Tesseract, compiled to WebAssembly and served from our own site. The picture
 * never leaves the device: it goes to a worker on this page and comes back as
 * words, each with where it is.
 *
 * ONE WORKER, KEPT WARM FOR A WHILE. Starting it is most of the wait, and an
 * enquiry is often several pages one after another. Let go after a minute's
 * quiet, because the engine holds some hundred megabytes a cheap phone needs
 * back.
 */

import type { Worker as Reader } from 'tesseract.js'

import { pictureEngine } from '../../web/engines'
import { blobOf } from '../photos/resize'
import { CaptureError, type Captured, type SeenWord, type TextRecognitionPort, available, unavailable } from './port'

const IDLE_MS = 60_000
/** Below this the "words" are the texture of a lorry, not writing. */
const READABLE = 35
/** Below this some of the words are wrong, and a second look is worth its second. */
const SURE = 88

let reader: Promise<Reader> | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let tail: Promise<unknown> = Promise.resolve()

function start(): Promise<Reader> {
  if (reader === null) {
    /*
     * A start that fails is SAID here, by hand. Tesseract swallows it: the
     * promise it gave out then never settles, and a picture "being read"
     * would have gone on being read for ever.
     */
    reader = import('tesseract.js').then(
      ({ createWorker, OEM }) =>
        new Promise<Reader>((ready, failed) => {
          const options = {
            ...pictureEngine(),
            // A script from a blob is a script from anywhere, as far as the
            // security policy can tell. Ours is a file on our own site.
            workerBlobURL: false,
            // The service worker keeps these files; a second copy is only weight.
            cacheMethod: 'none',
            errorHandler: (cause: unknown) => failed(new Error(String(cause))),
          }
          createWorker('eng', OEM.LSTM_ONLY, options).then(ready, failed)
        }),
    )
    // A start that failed (no connection the first time) may be tried again.
    reader.catch(() => {
      reader = null
    })
  }
  return reader
}

function release(): void {
  const held = reader
  reader = null
  void held?.then((worker) => worker.terminate()).catch(() => undefined)
}

/**
 * SMALL LETTERS ARE READ BY MAKING THEM BIGGER. A parts table in a screenshot
 * of an email came back as nonsense at its own size, or as nothing at all, and
 * whole at two or three times it. Past four million pixels it only gets slower.
 */
const PIXELS = 4_000_000
const LARGEST = 3.5
/** Past this a phone's canvas gives up. */
const EDGE = 12_000

export function readingScale(width: number, height: number): number {
  return Math.min(LARGEST, Math.sqrt(PIXELS / (width * height)), EDGE / Math.max(width, height))
}

async function drawn(picture: Blob, times = 1): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(picture).catch(() => {
    throw new CaptureError('nothing_captured')
  })
  const scale = readingScale(bitmap.width, bitmap.height) * times
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (context === null) throw new CaptureError('engine_failed', 'no canvas')
  // Paper, not black, behind a picture with see-through parts.
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

async function read(picture: Blob, everything: boolean): Promise<Captured> {
  const canvas = await drawn(picture)
  const { width: w, height: h } = canvas
  const worker = await start()
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true })
  const text = data.text.trim()
  // Kept whole when it is only to be searched: a doubtful word found is worth
  // more than a page that says nothing.
  if (text === '' || (!everything && data.confidence < READABLE)) throw new CaptureError('nothing_captured')

  const words: SeenWord[] = (data.blocks ?? [])
    .flatMap((block) => block.paragraphs)
    .flatMap((paragraph) => paragraph.lines)
    .flatMap((line) => line.words)
    .map(({ text: t, bbox: { x0, y0, x1, y1 } }) => ({
      t,
      x: x0 / w,
      y: y0 / h,
      w: (x1 - x0) / w,
      h: (y1 - y0) / h,
    }))
  /*
   * READ TWICE WHEN UNSURE. Two sizes stumble over different words, so on small
   * lettering the pair find what neither finds alone.
   */
  if (!everything || data.confidence >= SURE) return { text, partial: false, words }
  const again = await worker.recognize(await drawn(picture, 0.6), {}, { text: true })
  return { text, partial: false, words, also: again.data.text.trim() }
}

export const browserReader: TextRecognitionPort = {
  availability: () =>
    Promise.resolve(
      typeof Worker === 'undefined' || typeof WebAssembly === 'undefined'
        ? unavailable('no_engine')
        : available(),
    ),
  readImage: ({ dataUrl, from, everything = false }) => {
    clearTimeout(idle)
    // In turn: two pages at once is twice the memory and no sooner.
    const result = tail.then(() => read(from ?? blobOf(dataUrl), everything))
    tail = result.catch(() => undefined).then(() => {
      clearTimeout(idle)
      idle = setTimeout(release, IDLE_MS)
    })
    return result.catch((cause: unknown) => {
      throw cause instanceof CaptureError
        ? cause
        : new CaptureError('engine_failed', cause instanceof Error ? cause.message : String(cause))
    })
  },
}
