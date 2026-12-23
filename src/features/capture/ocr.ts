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
import { asBlob, blobOf, openPicture } from '../../web/draw'
import { TookTooLong } from '../../web/inTime'
import { CaptureError, type Captured, type SeenWord, type TextRecognitionPort, available, unavailable } from './port'

const IDLE_MS = 60_000
/** Below this the "words" are the texture of a lorry, not writing. */
const READABLE = 35
/**
 * Below this most of the words are wrong. Measured, 23 Dec 2026: fourteen
 * samples of real handwriting scored 28 to 67 with about a quarter of their
 * words right; the owner's printed enquiries scored 76 to 87 with nearly all.
 */
const TRUSTED = 70
/** Below this some of the words are wrong, and a second look is worth its second. */
const SURE = 88

let reader: Promise<Reader> | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let tail: Promise<unknown> = Promise.resolve()
/** Who to tell how far the engine has got: whoever's picture is in it. */
let tell: ((status: string, fraction: number) => void) | undefined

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
            logger: ({ status, progress }: { status: string; progress: number }) => tell?.(status, progress),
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
 * whole at two or three times it.
 *
 * AND LARGE PICTURES BY MAKING THEM SMALLER. Measured on real enquiries from
 * 1.2 to 4 million pixels: at 1.2 a tall one lost a part's name, from 1.8 up
 * every word was there, and each million more only took longer.
 */
const PIXELS = 2_400_000
const LARGEST = 3.5
/** Past this a phone's canvas gives up. */
const EDGE = 12_000

export function readingScale(width: number, height: number): number {
  return Math.min(LARGEST, Math.sqrt(PIXELS / (width * height)), EDGE / Math.max(width, height))
}

/** As the reader wants it, and how big that is. */
async function drawn(picture: Blob, times = 1): Promise<{ image: Blob; width: number; height: number }> {
  const opened = await openPicture(picture).catch((cause: unknown) => {
    throw cause instanceof TookTooLong ? cause : new CaptureError('nothing_captured')
  })
  try {
    const { width: w, height: h } = opened.size
    const scale = readingScale(w, h) * times
    const to = { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
    const [image] = await opened.make({ from: opened.size, to, type: 'image/jpeg', quality: 0.95 })
    if (image === undefined) throw new CaptureError('engine_failed', 'no canvas')
    return { image: asBlob(image), ...to }
  } finally {
    opened.close()
  }
}

/** The second look: small enough to stumble over different words. */
const SMALLER = 0.6
/** Getting the engine ready is the first tenth of the bar. */
const READY = 0.1

interface Look {
  readonly everything: boolean
  readonly again: boolean
  readonly onProgress: ((fraction: number) => void) | undefined
}

async function read(picture: Blob, { everything, again, onProgress }: Look): Promise<Captured> {
  let most = 0
  const reached = (fraction: number): void => {
    if (fraction <= most) return
    most = fraction
    onProgress?.(fraction)
  }
  tell = (status, fraction) =>
    reached(status === 'recognizing text' ? READY + (1 - READY) * fraction : READY * 0.9 * fraction)
  const [{ image, width: w, height: h }, worker] = await Promise.all([drawn(picture, again ? SMALLER : 1), start()])
  reached(READY)
  const { data } = await worker.recognize(image, {}, { text: true, blocks: !again })
  const text = data.text.trim()
  if (again) return { text, partial: false }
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
   * lettering the pair find what neither finds alone. The caller asks for the
   * second: these words need not wait for it, and nor need the next picture.
   */
  return {
    text,
    partial: false,
    words,
    ...(everything && data.confidence < SURE ? { unsure: true } : {}),
    ...(everything && data.confidence < TRUSTED ? { poor: true } : {}),
  }
}

/**
 * STOPPED WHEN IT IS GIVEN UP ON. A reader that hangs used to be left where it
 * was, and as they are read in turn every picture after it hung as well.
 */
const until = <T,>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> =>
  new Promise<T>((done, failed) => {
    const stop = (): void => {
      release()
      failed(new CaptureError('engine_failed', 'given up on'))
    }
    if (signal?.aborted === true) return failed(new CaptureError('engine_failed', 'given up on'))
    signal?.addEventListener('abort', stop, { once: true })
    void work()
      .then(done, failed)
      .finally(() => signal?.removeEventListener('abort', stop))
  })

const rest = (): void => {
  clearTimeout(idle)
  idle = setTimeout(release, IDLE_MS)
}

export const browserReader: TextRecognitionPort = {
  availability: () =>
    Promise.resolve(
      typeof Worker === 'undefined' || typeof WebAssembly === 'undefined'
        ? unavailable('no_engine')
        : available(),
    ),
  warm: () => {
    void start().catch(() => undefined)
    rest()
  },
  readImage: ({ dataUrl, from, everything = false, again = false, onProgress, signal }) => {
    clearTimeout(idle)
    // In turn: two pages at once is twice the memory and no sooner.
    const result = tail.then(() => until(signal, () => read(from ?? blobOf(dataUrl), { everything, again, onProgress })))
    tail = result.catch(() => undefined).then(() => {
      tell = undefined
      rest()
    })
    return result.catch((cause: unknown) => {
      throw cause instanceof CaptureError
        ? cause
        : new CaptureError('engine_failed', cause instanceof Error ? cause.message : String(cause))
    })
  },
}
