/**
 * WHATEVER WAS DROPPED IN, and the words on it.
 *
 * Nothing is turned away. A picture is read, a PDF is opened, a document has
 * its words taken out, and anything else is kept as it came. What could not be
 * read SAYS so on the page: a page nobody read used to look exactly like one
 * that was read and had nothing on it, and a search missed it in silence.
 */

import type { PageReading } from '../../../domain/requests/types'
import { capturePorts } from '../../capture/ports'
import { CaptureError } from '../../capture/port'
import { placeWords, type ReadPage } from '../ingest'
import { inTime } from './inTime'
import { officeText, wordsIn } from './office'
import { isOldOffice, xlsText } from './xls'

export const nameOf = (file: Blob): string => ('name' in file && typeof file.name === 'string' ? file.name : '')

/** What a file is, from what is in it: a name can say anything. */
export function kindOf(bytes: Uint8Array, type: string): 'pdf' | 'picture' | 'other' {
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) return 'pdf'
  return type.startsWith('image/') ? 'picture' : 'other'
}

/** The words on a picture, first look. */
export async function readPicture(
  dataUrl: string,
  from: Blob | undefined,
  onProgress: (fraction: number) => void,
): Promise<ReadPage> {
  try {
    const { text, unsure, poor, words } = await inTime(
      capturePorts().text.readImage({ dataUrl, everything: true, onProgress, ...(from === undefined ? {} : { from }) }),
    )
    if (text.trim() === '') return { text: '', reading: 'blank' }
    return {
      text,
      ...(unsure === true ? { unsure } : {}),
      ...(poor === true ? { reading: 'poor' as const } : {}),
      ...(words === undefined ? {} : { words: placeWords(text, words) }),
    }
  } catch (cause) {
    console.warn('A page was not read:', cause instanceof CaptureError ? (cause.cause ?? cause.refusal) : cause)
    // Looked and saw nothing is an answer. Everything else is a failure.
    const reading: PageReading =
      cause instanceof CaptureError && cause.refusal === 'nothing_captured' ? 'blank' : 'failed'
    return { text: '', reading }
  }
}

/** What a second look at a doubtful one saw. Nothing, when it could not. */
export const lookAgain = (dataUrl: string, from: Blob | undefined): Promise<string> =>
  inTime(
    capturePorts().text.readImage({ dataUrl, everything: true, again: true, ...(from === undefined ? {} : { from }) }),
  ).then(
    ({ text }) => text,
    () => '',
  )

/** The words of a file that is words, or null when it is not. */
async function textOf(bytes: Uint8Array): Promise<string | null> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return officeText(bytes)
  if (isOldOffice(bytes)) return xlsText(bytes)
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

/** A document, a message, a spreadsheet, or something nothing here opens. */
export async function readOther(bytes: Uint8Array): Promise<ReadPage> {
  const text = await textOf(bytes).catch(() => null)
  if (text === null) return { text: '', reading: 'unreadable' }
  return text === '' ? { text, reading: 'blank' } : { text }
}
