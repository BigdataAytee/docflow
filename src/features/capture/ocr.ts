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

import { READ_PATH } from '../../web/engine-paths'
import { CaptureError, type Captured, type SeenWord, type TextRecognitionPort, available, unavailable } from './port'

const IDLE_MS = 60_000
/** Below this the "words" are the texture of a lorry, not writing. */
const READABLE = 35

let reader: Promise<Reader> | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let tail: Promise<unknown> = Promise.resolve()

const at = (path: string): string => new URL(`${READ_PATH}${path}`, globalThis.location.origin).href

function start(): Promise<Reader> {
  if (reader === null) {
    reader = import('tesseract.js').then(({ createWorker, OEM }) =>
      createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: at('worker.min.js'),
        corePath: at(''),
        langPath: at(''),
        // A script from a blob is a script from anywhere, as far as the
        // security policy can tell. Ours is a file on our own site.
        workerBlobURL: false,
        // The service worker keeps these files; a second copy is only weight.
        cacheMethod: 'none',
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

const sizeOf = (dataUrl: string): Promise<{ w: number; h: number }> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ w: image.naturalWidth, h: image.naturalHeight })
    image.onerror = () => reject(new CaptureError('nothing_captured'))
    image.src = dataUrl
  })

async function read(dataUrl: string): Promise<Captured> {
  const { w, h } = await sizeOf(dataUrl)
  const worker = await start()
  const { data } = await worker.recognize(dataUrl, {}, { text: true, blocks: true })
  const text = data.text.trim()
  if (text === '' || data.confidence < READABLE) throw new CaptureError('nothing_captured')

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
  return { text, partial: false, words }
}

export const browserReader: TextRecognitionPort = {
  availability: () =>
    Promise.resolve(
      typeof Worker === 'undefined' || typeof WebAssembly === 'undefined'
        ? unavailable('no_engine')
        : available(),
    ),
  readImage: ({ dataUrl }) => {
    clearTimeout(idle)
    // In turn: two pages at once is twice the memory and no sooner.
    const result = tail.then(() => read(dataUrl))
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
