/**
 * A PDF: the words every page carries, then a picture of each.
 *
 * WORDS FIRST, all of them. Most enquiries sent as a PDF were typed, so their
 * words are in the file and come out of it exactly and at once: it can be
 * searched long before its pages have been drawn. A scan has none, or only
 * the name of the app that scanned it, and that page is read as a picture.
 */

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'

import { pdfEngine } from '../../../web/engines'
import type { SeenWord } from '../../capture/port'
import { inTime } from './inTime'

export interface PdfPage {
  readonly text: string
  readonly words: readonly SeenWord[]
  /** Its own words are missing or unusable: read the picture. */
  readonly scanned: boolean
}

/** Three million pixels: what is kept of a page, and more than the reader needs. */
const PIXELS = 3_000_000
/** Fewer letters than this is a scanner's stamp, not somebody's enquiry. */
const TYPED = 40

/** Letters a person could search for. A font with no key gives nonsense instead. */
const usable = (text: string): number => (text.match(/[\p{L}\p{N}]/gu) ?? []).length
const nonsense = (text: string): number => (text.match(/[\uE000-\uF8FF\uFFFD]/g) ?? []).length

interface Piece {
  readonly str: string
  readonly transform: number[]
  readonly width: number
  readonly hasEOL: boolean
}

async function wordsOf(page: PDFPageProxy): Promise<{ text: string; words: SeenWord[] }> {
  const { Util } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const view = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const words: SeenWord[] = []
  let text = ''
  let line: { y: number; end: number } | null = null
  for (const item of items) {
    if (!('str' in item)) continue
    const { str, transform, width, hasEOL } = item as Piece
    if (str !== '') {
      const [, , c, d, x, y] = Util.transform(view.transform, transform) as [number, number, number, number, number, number]
      const height = Math.hypot(c, d)
      if (line !== null && text !== '' && !/\s$/.test(text)) {
        if (Math.abs(y - line.y) > height * 0.5) text += '\n'
        else if (x - line.end > height * 0.15 || x < line.end - height) text += ' '
      }
      text += str
      line = { y, end: x + width }
      // One box for the run; each word gets its share of it.
      for (const found of str.matchAll(/\S+/g)) {
        words.push({
          t: found[0],
          x: (x + (width * found.index) / str.length) / view.width,
          y: (y - height) / view.height,
          w: (width * found[0].length) / str.length / view.width,
          h: (height * 1.2) / view.height,
        })
      }
    }
    if (hasEOL && !text.endsWith('\n')) text += '\n'
  }
  return { text: text.trim(), words }
}

async function pictureOf(page: PDFPageProxy): Promise<Blob> {
  const size = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.sqrt(PIXELS / (size.width * size.height)) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport }).promise
  const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92))
  // Given back now: a phone holds only so many of these at once.
  canvas.width = 0
  canvas.height = 0
  if (picture === null) throw new Error('the page could not be drawn')
  return picture
}

export interface OpenPdf {
  readonly pages: readonly PdfPage[]
  /** A4 at something a phone can show and a person can zoom into. */
  picture(index: number): Promise<Blob>
  close(): void
}

/**
 * Opens it and takes the words. Rejects with pdf.js's own error, whose `name`
 * says a password is wanted. Whoever opens it closes it.
 */
export async function openPdf(bytes: Uint8Array): Promise<OpenPdf> {
  const { getDocument, PDFWorker } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { worker: start, options } = pdfEngine()
  const port = start()
  let failed: (cause: Error) => void = () => undefined
  // Without this a worker that never starts is a page that reads for ever.
  const broken = new Promise<never>((_resolve, reject) => {
    failed = reject
  })
  port.addEventListener('error', () => failed(new Error('the PDF reader did not start')))
  const worker = new PDFWorker({ port } as unknown as ConstructorParameters<typeof PDFWorker>[0])
  // A copy: pdf.js takes the bytes it is given with it.
  const task = getDocument({ ...options, data: bytes.slice(), worker })
  const close = (): void => {
    // Not waited for: it asks the worker, and one that died never answers.
    void task.destroy().catch(() => undefined)
    worker.destroy()
    port.terminate()
  }
  try {
    const file: PDFDocumentProxy = await inTime(Promise.race([task.promise, broken]))
    const pages: PdfPage[] = []
    for (let number = 1; number <= file.numPages; number += 1) {
      const { text, words } = await inTime(file.getPage(number).then(wordsOf))
      pages.push({ text, words, scanned: usable(text) < TYPED || nonsense(text) > usable(text) * 0.2 })
    }
    return {
      pages,
      picture: (index) =>
        inTime(
          file.getPage(index + 1).then(async (page) => {
            const picture = await pictureOf(page)
            page.cleanup()
            return picture
          }),
        ),
      close,
    }
  } catch (cause) {
    close()
    throw cause
  }
}
