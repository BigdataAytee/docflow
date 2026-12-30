/**
 * A file given to the assistant, as words. The same readers as Requests: what a
 * file says of itself first; a picture by what it asks for, or failing that by
 * the words this device can make out.
 */
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { type Contact, FIELDS, fromContactFile, isContactFile, isSomebody } from '../../features/contacts/contact'
import { seenOn } from '../../features/capture/online'
import { blobOf, pageCopy } from '../../features/photos/resize'
import { kindOf, readOther, readPicture } from '../../features/requests/files/land'
import { openPdf } from '../../features/requests/files/pdf'
import { inWords } from '../../features/requests/details'
import { inTime } from '../../web/inTime'

const OPEN_MS = 30_000
/** An enquiry is a few pages; a scanned catalogue is not one. */
const MOST_SCANS = 12
/** About fifteen pages of close print: past it the rest is paid for and not needed. */
const MOST_WORDS = 60_000

const nobodyWatching = (): void => undefined

/** What a file has on it: its words, and whose details it is when it is nothing else. */
export interface Looked {
  readonly text: string
  readonly contacts: readonly Contact[]
}
const inLines = (contact: Contact): string => FIELDS.flatMap((field) => contact[field] ?? []).join('\n')

/** `key` is the one Requests gives the same page, so that it is only read once. */
async function wordsOnPicture(dataUrl: string, picture: Blob | undefined, key: string | undefined): Promise<Looked> {
  const seen = await seenOn(picture ?? blobOf(dataUrl), key).catch(() => null)
  if (seen?.contact !== undefined && isSomebody(seen.contact)) return { text: inLines(seen.contact), contacts: [seen.contact] }
  const asked = seen === null ? '' : inWords(seen)
  return { text: asked === '' ? (await readPicture(dataUrl, picture, nobodyWatching)).text : asked, contacts: [] }
}

async function wordsOfPdf(bytes: Uint8Array, print: string | null): Promise<string> {
  const open = await inTime(openPdf(bytes), OPEN_MS)
  try {
    const pages: string[] = []
    let scans = 0
    for (const [index, page] of open.pages.entries()) {
      if (!page.scanned) pages.push(page.text)
      else if (scans < MOST_SCANS) {
        scans += 1
        const { dataUrl, made } = await inTime(open.picture(index).then(pageCopy), OPEN_MS)
        pages.push((await wordsOnPicture(dataUrl, made, print === null ? undefined : `${print}:${index}`)).text, page.text)
      }
    }
    return pages.join('\n\n')
  } finally {
    open.close()
  }
}

async function wordsOfOne(file: File, print: string | null): Promise<Looked> {
  const copy = await inTime(pageCopy(file), OPEN_MS)
  return wordsOnPicture(copy.dataUrl, copy.smaller ? copy.made : file, print === null ? undefined : `${print}:0`)
}

async function ofOther(bytes: Uint8Array): Promise<Looked> {
  const text = new TextDecoder().decode(bytes.subarray(0, MOST_WORDS * 4))
  // It says exactly what is what, so there is nothing to read or to ask.
  return isContactFile(text) ? { text, contacts: fromContactFile(text) } : { text: (await readOther(bytes)).text, contacts: [] }
}

/** Empty when nothing could be read in it, and never a wait without an end. */
export async function lookedAt(file: File): Promise<Looked & { readonly print?: string }> {
  try {
    const bytes = new Uint8Array(await inTime(file.arrayBuffer(), OPEN_MS))
    const kind = kindOf(bytes, file.type)
    const print = await fingerprintOf(bytes)
    const { text, contacts } =
      kind === 'pdf'
        ? { text: await wordsOfPdf(bytes, print), contacts: [] }
        : kind === 'picture'
          ? await wordsOfOne(file, print)
          : await ofOther(bytes)
    return { text: text.trim().slice(0, MOST_WORDS), contacts, ...(print === null ? {} : { print }) }
  } catch (cause) {
    console.warn('A file was not read:', cause)
    return { text: '', contacts: [] }
  }
}
