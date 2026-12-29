/**
 * THE FILE ITSELF, KEPT SMALL (owner, 29 Dec 2026).
 *
 * A scanned order is a picture of paper in a PDF, megabytes of it, and it is
 * the pictures that weigh. Those are made again (`small.worker.ts`), and
 * everything else in the PDF stays as it came: its words, its lines, its
 * stamps. What cannot be made smaller safely is kept as it is.
 */
import type { PageFile } from '../../../domain/requests/types'
import { blobOf } from '../../../web/draw'
import { inTime } from '../../../web/inTime'
import { WORTH, through } from './pack'
import { openPdf } from './pdf'

/** Smaller than this is small already. */
const SMALL = 60_000
const PATIENCE_MS = 40_000

async function madeSmall(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const worker = new Worker(new URL('./small.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await inTime(
      new Promise<Uint8Array<ArrayBuffer>>((done, fail) => {
        worker.onmessage = ({ data }: MessageEvent<Uint8Array<ArrayBuffer> | string>) => (typeof data === 'string' ? fail(new Error(data)) : done(data))
        worker.onerror = (event) => fail(new Error(event.message))
        worker.postMessage(bytes)
      }),
      PATIENCE_MS,
    )
  } finally {
    worker.terminate()
  }
}

/** The same pages, with the same words on them, or it is not the same file. */
async function same(one: Uint8Array, other: Uint8Array): Promise<boolean> {
  const words = async (bytes: Uint8Array): Promise<string> => {
    const open = await openPdf(bytes)
    open.close()
    return JSON.stringify(open.pages.map(({ text }) => text))
  }
  return (await words(one)) === (await words(other))
}

/** What came, or the same made smaller. It never fails: what came is always an answer. */
export async function smallPdf(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  // Signed, a changed byte is a signature that no longer holds.
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return bytes
  if (bytes.length < SMALL || new TextDecoder('latin1').decode(bytes).includes('/ByteRange')) return bytes
  try {
    const small = await madeSmall(bytes)
    return small.length < bytes.length * WORTH && (await inTime(same(bytes, small), PATIENCE_MS)) ? small : bytes
  } catch (cause) {
    console.warn('A PDF is kept as it came:', cause)
    return bytes
  }
}

/** A letter, a message, an old spreadsheet: packed, when that saves anything. Null when it does not. */
export async function packedFile(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null> {
  if (bytes.length < 2_000 || typeof CompressionStream === 'undefined') return null
  const small = await through(bytes, new CompressionStream('gzip')).catch(() => null)
  return small !== null && small.length < bytes.length * WORTH ? small : null
}
/** The file as it came, from what is kept of it. */
export async function fileBytes(dataUrl: string, file: PageFile | undefined): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(await blobOf(dataUrl).arrayBuffer())
  return file?.packed === true ? through(bytes, new DecompressionStream('gzip')) : bytes
}
