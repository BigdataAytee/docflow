/**
 * WHATEVER WAS DROPPED IN, as pages of an enquiry.
 *
 * Nothing is turned away. A picture is read, a PDF is opened, a document has
 * its words taken out, and anything else is kept as it came. What could not be
 * read SAYS so on the page: a page nobody read used to look exactly like one
 * that was read and had nothing on it, and a search missed it in silence.
 */

import type { PageReading } from '../../../domain/requests/types'
import { capturePorts } from '../../capture/ports'
import { CaptureError, type Captured } from '../../capture/port'
import { shrinkPage } from '../../photos/resize'
import { placeWords, type Landed, type LandedPage } from '../ingest'
import { inTime } from './inTime'
import { officeText, wordsIn } from './office'
import { readPdf } from './pdf'

export type OnPage = (page: number, of: number) => void

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })

/** The words on a stored picture. `from` is the original, before it was shrunk. */
export async function readPicture(dataUrl: string, from?: Blob): Promise<LandedPage> {
  try {
    const { text, also, words }: Captured = await inTime(
      capturePorts().text.readImage({ dataUrl, everything: true, ...(from === undefined ? {} : { from }) }),
    )
    if (text.trim() === '') return { dataUrl, text: '', reading: 'blank' }
    return { dataUrl, text, ...(also === undefined ? {} : { also }), ...(words === undefined ? {} : { words: placeWords(text, words) }) }
  } catch (cause) {
    console.warn('A page was not read:', cause instanceof CaptureError ? (cause.cause ?? cause.refusal) : cause)
    // Looked and saw nothing is an answer. Everything else is a failure.
    const reading: PageReading =
      cause instanceof CaptureError && cause.refusal === 'nothing_captured' ? 'blank' : 'failed'
    return { dataUrl, text: '', reading }
  }
}

const nameOf = (file: Blob): string => ('name' in file && typeof file.name === 'string' ? file.name : '')

async function landPdf(bytes: Uint8Array, onPage: OnPage): Promise<LandedPage[]> {
  const pages: LandedPage[] = []
  try {
    await readPdf(bytes, async (page, index, count) => {
      onPage(index + 1, count)
      const dataUrl = await shrinkPage(page.picture)
      if (!page.scanned) {
        pages.push({ dataUrl, text: page.text, words: placeWords(page.text, page.words) })
        return
      }
      const seen = await readPicture(dataUrl, page.picture)
      // What little it did carry is kept too, and is searched with the rest.
      const text = [seen.text, page.text].filter((part) => part !== '').join('\n')
      const { reading, ...read } = seen
      // A scanner's stamp is not the page having been read.
      const still = reading === 'blank' && text !== '' ? undefined : reading
      pages.push({ ...read, text, ...(still === undefined ? {} : { reading: still }) })
    })
  } catch (cause) {
    const why = cause instanceof Error ? cause.name : ''
    const reading: PageReading =
      why === 'PasswordException' ? 'locked' : why === 'InvalidPDFException' ? 'unreadable' : 'failed'
    // Half a file read is not the file read: what there is, and a page that says so.
    return [...pages, { text: '', reading }]
  }
  return pages.length === 0 ? [{ text: '', reading: 'unreadable' }] : pages
}

/** The words of a file that is words, or null when it is not. */
async function textOf(bytes: Uint8Array): Promise<string | null> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return officeText(bytes)
  const wide = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)
  try {
    const text = new TextDecoder(wide ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8', { fatal: true }).decode(bytes)
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000E-\u001A]/.test(text)) return null
    return /^\s*(<!doctype|<html|<\?xml|<svg)/i.test(text) ? wordsIn(text) : text.trim()
  } catch {
    return null
  }
}

/** One file, ready to become a page or several. Rejects only when it cannot be opened at all. */
export async function land(file: Blob, onPage: OnPage = () => undefined): Promise<Landed> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  const isPdf = head.includes('%PDF-')
  if (!isPdf && (file.type.startsWith('image/') || file.type === '')) {
    const picture = await shrinkPage(file).catch(() => undefined)
    if (picture !== undefined) return readPicture(picture, file)
  }

  const kept = { name: nameOf(file), type: isPdf ? 'application/pdf' : file.type, dataUrl: await dataUrlOf(file) }
  let pages: LandedPage[]
  if (isPdf) pages = await landPdf(bytes, onPage)
  else {
    const text = await textOf(bytes).catch(() => null)
    if (text === null) pages = [{ text: '', reading: 'unreadable' }]
    else pages = [{ text, ...(text === '' ? { reading: 'blank' as const } : {}) }]
  }
  return { file: kept, pages, text: pages.map((page) => page.text).join('\n') }
}
