/**
 * PICTURES ARE MADE ON A THREAD OF THEIR OWN.
 *
 * On the page, a browser packs a canvas into a file only when the page is
 * idle, and an app with anything moving on a slow phone never is: it waits up
 * to seven seconds and then does it anyway. A photo needed that twice, so a
 * good one sat at nought for fourteen seconds and looked like an app that had
 * hung (23 Dec 2026). A worker does not wait, and holds nothing up meanwhile.
 */
import { drawEngine } from './engines'
import { TookTooLong, inTime } from './inTime'
import type { Answer, Ask } from './draw.worker'
import { paint, type Size, type Wanted } from './paint'

/** A photo that has not opened by now is not going to. */
export const OPEN_MS = 20_000

/** A blob from the worker; packed as text where the page had to do it. */
export type Made = Blob | string

export interface Opened {
  readonly size: Size
  make(...wanted: Wanted[]): Promise<Made[]>
  close(): void
}

let worker: Worker | null = null
let next = 0
/** It has answered once, so it runs here. */
let runs = false
/** It never started: a page that may not have one. Pictures are made on the page. */
let barred = false
const waiting = new Map<number, { done: (answer: Answer) => void; failed: (cause: Error) => void }>()

/** Let go of, with whatever is in it: the next picture gets a new one. */
function drop(cause: Error): void {
  worker?.terminate()
  worker = null
  for (const { failed } of waiting.values()) failed(cause)
  waiting.clear()
}

function start(): Worker {
  if (worker !== null) return worker
  worker = drawEngine()
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    runs = true
    waiting.get(data.id)?.done(data)
    waiting.delete(data.id)
  }
  worker.onerror = () => drop(new Error('the drawing thread did not start'))
  return worker
}

async function ask(message: Ask, transfer: Transferable[] = []): Promise<Answer> {
  const answer = new Promise<Answer>((done, failed) => {
    waiting.set(message.id, { done, failed })
    start().postMessage(message, transfer)
  })
  try {
    const said = await inTime(answer, OPEN_MS)
    if ('failed' in said) throw new Error(said.failed)
    return said
  } catch (cause) {
    if (cause instanceof TookTooLong) drop(cause)
    throw cause
  }
}

const threaded = (): boolean => !barred && typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined'

/** Rejects when it is not a picture this browser can open. The caller closes it. */
export async function openPicture(source: Blob | ImageBitmap): Promise<Opened> {
  const blob = source instanceof Blob
  if (!threaded()) {
    const picture = blob ? await inTime(createImageBitmap(source, { imageOrientation: 'from-image' }), OPEN_MS) : source
    return {
      size: { width: picture.width, height: picture.height },
      make: (...wanted) =>
        Promise.resolve(
          wanted.map((one) => {
            const canvas = document.createElement('canvas')
            paint(canvas, picture, one)
            // At once, and not when the page is next idle.
            const made = canvas.toDataURL(one.type, one.quality)
            canvas.width = 0
            return made
          }),
        ),
      close: () => picture.close(),
    }
  }
  next += 1
  const id = next
  let said: Answer
  try {
    said = await ask(blob ? { id, open: source } : { id, hold: source }, blob ? [] : [source])
  } catch (cause) {
    if (runs || cause instanceof TookTooLong) throw cause
    barred = true
    console.warn('Pictures are made on the page here:', cause)
    // One handed over went with it, and only the caller can make another.
    if (!blob && source.width === 0) throw cause
    return openPicture(source)
  }
  return {
    size: 'size' in said ? said.size : { width: 0, height: 0 },
    make: async (...make) => {
      const answer = await ask({ id, make })
      return 'made' in answer ? [...answer.made] : []
    },
    close: () => worker?.postMessage({ id, close: true } satisfies Ask),
  }
}

/** What is on a canvas, as a file. */
export async function packed(canvas: HTMLCanvasElement, quality: number): Promise<Made> {
  const size = { width: canvas.width, height: canvas.height }
  const held = async (): Promise<Opened> => openPicture(await createImageBitmap(canvas))
  const picture = await held().catch((cause: unknown) => {
    if (threaded()) throw cause
    return held()
  })
  try {
    const [made] = await picture.make({ from: size, to: size, type: 'image/jpeg', quality })
    if (made === undefined) throw new Error('This browser cannot draw the page.')
    return made
  } finally {
    picture.close()
  }
}

export const asDataUrl = (made: Made): Promise<string> => (typeof made === 'string' ? Promise.resolve(made) : dataUrlOf(made))
export const asBlob = (made: Made): Blob => (typeof made === 'string' ? blobOf(made) : made)

export const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })

export function blobOf(dataUrl: string): Blob {
  const [head = '', payload = ''] = dataUrl.split(',', 2)
  // A plain loop: a function called for each byte takes a slow phone a third of a second.
  const text = atob(payload)
  const bytes = new Uint8Array(text.length)
  for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at)
  return new Blob([bytes], { type: /^data:([^;,]+)/.exec(head)?.[1] ?? '' })
}
