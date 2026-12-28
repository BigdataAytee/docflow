/**
 * A file given to the assistant, as words. The same readers as Requests: what a
 * file says of itself first; a picture by what it asks for, or failing that by
 * the words this device can make out.
 */
import { fingerprintOf } from '../../domain/requests/fingerprint'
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

/** `key` is the one Requests gives the same page, so that it is only read once. */
async function wordsOnPicture(dataUrl: string, picture: Blob | undefined, key: string | undefined): Promise<string> {
  const asked = await seenOn(picture ?? blobOf(dataUrl), key).then(inWords, () => '')
  return asked === '' ? (await readPicture(dataUrl, picture, nobodyWatching)).text : asked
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
        pages.push(await wordsOnPicture(dataUrl, made, print === null ? undefined : `${print}:${index}`), page.text)
      }
    }
    return pages.join('\n\n')
  } finally {
    open.close()
  }
}

async function wordsOfOne(file: File, print: string | null): Promise<string> {
  const copy = await inTime(pageCopy(file), OPEN_MS)
  return wordsOnPicture(copy.dataUrl, copy.smaller ? copy.made : file, print === null ? undefined : `${print}:0`)
}

/** Empty when nothing could be read in it, and never a wait without an end. */
export async function wordsOf(file: File): Promise<string> {
  try {
    const bytes = new Uint8Array(await inTime(file.arrayBuffer(), OPEN_MS))
    const kind = kindOf(bytes, file.type)
    const text =
      kind === 'pdf'
        ? await wordsOfPdf(bytes, await fingerprintOf(bytes))
        : kind === 'picture'
          ? await wordsOfOne(file, await fingerprintOf(bytes))
          : (await readOther(bytes)).text
    return text.trim().slice(0, MOST_WORDS)
  } catch (cause) {
    console.warn('A file was not read:', cause)
    return ''
  }
}
