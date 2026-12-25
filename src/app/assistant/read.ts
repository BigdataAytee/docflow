/**
 * A file given to the assistant, as words. The same readers as Requests: what
 * a file says of itself first, and a picture read only when it says nothing.
 */
import { pageCopy } from '../../features/photos/resize'
import { kindOf, readOther, readPicture } from '../../features/requests/files/land'
import { openPdf } from '../../features/requests/files/pdf'
import { inTime } from '../../web/inTime'

const OPEN_MS = 30_000
/** An enquiry is a few pages; a scanned catalogue is not one. */
const MOST_SCANS = 12
/** About fifteen pages of close print: past it the rest is paid for and not needed. */
const MOST_WORDS = 60_000

const nobodyWatching = (): void => undefined

async function wordsOfPdf(bytes: Uint8Array): Promise<string> {
  const open = await inTime(openPdf(bytes), OPEN_MS)
  try {
    const pages: string[] = []
    let scans = 0
    for (const [index, page] of open.pages.entries()) {
      if (!page.scanned) pages.push(page.text)
      else if (scans < MOST_SCANS) {
        scans += 1
        const { dataUrl, made } = await inTime(open.picture(index).then(pageCopy), OPEN_MS)
        pages.push((await readPicture(dataUrl, made, nobodyWatching)).text, page.text)
      }
    }
    return pages.join('\n\n')
  } finally {
    open.close()
  }
}

/** Empty when nothing could be read in it, and never a wait without an end. */
export async function wordsOf(file: File): Promise<string> {
  try {
    const bytes = new Uint8Array(await inTime(file.arrayBuffer(), OPEN_MS))
    const kind = kindOf(bytes, file.type)
    const text =
      kind === 'pdf'
        ? await wordsOfPdf(bytes)
        : kind === 'picture'
          ? (await readPicture((await inTime(pageCopy(file), OPEN_MS)).dataUrl, file, nobodyWatching)).text
          : (await readOther(bytes)).text
    return text.trim().slice(0, MOST_WORDS)
  } catch (cause) {
    console.warn('A file was not read:', cause)
    return ''
  }
}
