/**
 * READING PAGES, behind everything else.
 *
 * The request exists before any of this runs. Each step writes what it learned
 * to the record as soon as it knows it, so whoever is looking sees the page
 * fill in, and an app closed half-way has kept everything up to there.
 *
 * THREE LANES. Pictures are KEPT first, all of them, before the reading of the
 * first has finished: until its copy is stored a picture exists nowhere else.
 * Drawing a PDF's pages waits behind that, and has a lane of its own so fifty
 * pages do not stand in front of the next file.
 */

import type { AppActions } from '../store'
import type { AssetRecord } from '../../data/repositories'
import { readingOf, type PageDetails, type RequestPage, type RequestPatch, type RequestRecord } from '../../domain/requests/types'
import { blobOf, dataUrlOf, pageCopy, type PageCopy } from '../../features/photos/resize'
import { together } from '../../domain/requests/order'
import { fileBytes, packedFile, smallPdf } from '../../features/requests/files/small'
import { kindOf, lookAgain, nameOf, readOther, readPicture } from '../../features/requests/files/land'
import { seenOn } from '../../features/capture/online'
import { NotReadOnline } from '../../data/pictureReader'
import { detailsFrom } from '../../features/requests/details'
import { openPdf, type PdfPage } from '../../features/requests/files/pdf'
import { placeWords, type ReadPage } from '../../features/requests/ingest'
import { TookTooLong, inTime } from '../../web/inTime'
import { lane } from './lane'
import { LANDED, dropFile, setProgress } from './live'
import { unsaved } from './unsaved'

export interface PageWorkDeps {
  readonly actions: () => AppActions
  readonly assetOf: (id: string) => Promise<AssetRecord | null>
  readonly discard: (id: string) => Promise<void>
  /** The request a page is on now: it may have been added to another since. */
  readonly homeOf: (requestId: string) => string
  /** The details `words` give, on top of what the request already has. */
  readonly details: (stored: RequestRecord, words: string) => RequestPatch
  /** The words of a request changed, and its details with them. */
  readonly onRead: (request: RequestRecord) => void
  readonly onProblem: (requestId: string, cause: unknown) => void
}

export interface PageWork {
  /** A file just dropped, whose page is already on the request. */
  keep(requestId: string, pageId: string, file: Blob, bytes: Uint8Array): void
  /** A page kept earlier and not read, or not all of it. */
  resume(requestId: string, page: RequestPage): void
  /** Pictures nobody could say the details of, asked about again. */
  ask(requestId: string, page: RequestPage): void
}

/** By page. A detail said to be undefined is taken off it. */
type Changes = ReadonlyMap<string, { readonly [K in keyof RequestPage]?: RequestPage[K] | undefined }>

/** How a page stands once it has been read: these are said, or they are gone. */
const read = (page: ReadPage) => ({ ...page, reading: page.reading, unsure: page.unsure })

/** It has been opened, and the reading of it begins. */
const OPENED = 0.05
/** Longer than keeping one ever takes. Past it the next file is let through. */
const KEEP_MS = 60_000

const WAITING: PageDetails = { state: 'waiting' }
/** A scanned catalogue would use up the day. The rest are read when somebody asks. */
const MOST_ASKED = 6

/** Pages of a PDF whose pictures are written together: each write is the whole row. */
const TOGETHER = 8

/** Until a copy is stored a file exists nowhere else, so closing the app is asked about. */
const stay = (event: BeforeUnloadEvent): void => event.preventDefault()
function holdOpen(pageId: string, hold: boolean): void {
  if (hold) unsaved.add(pageId)
  else unsaved.delete(pageId)
  // Only while there is a reason: a page with this set is slower to come back to.
  if (unsaved.size > 0) window.addEventListener('beforeunload', stay)
  else window.removeEventListener('beforeunload', stay)
}

export function pageWork(deps: PageWorkDeps): PageWork {
  const keeping = lane()
  const drawing = lane()
  const reading = lane()
  // Somebody else's machine does not mind several.
  const asking = lane(() => 3)

  /** Null when the page is gone: its request was deleted while it was read. */
  const change = async (
    requestId: string,
    changes: Changes,
    words?: string,
    more: (page: RequestPage) => readonly RequestPage[] = () => [],
  ): Promise<RequestRecord | null> => {
    const home = deps.homeOf(requestId)
    const updated = await deps.actions().updateRequest(home, (stored) => {
      if (deps.homeOf(requestId) !== home || !stored.pages.some((page) => changes.has(page.id))) return null
      const pages = stored.pages.flatMap((page) => {
        const next = { ...page, ...changes.get(page.id) } as RequestPage
        return changes.has(page.id) ? [next, ...more(next)] : [page]
      })
      return words === undefined ? { pages } : deps.details({ ...stored, pages }, words)
    })
    if (updated === null && deps.homeOf(requestId) !== home) return change(requestId, changes, words, more)
    if (updated !== null && words !== undefined) deps.onRead(updated)
    return updated
  }

  const store = async (dataUrl: string): Promise<string> =>
    (await deps.actions().storeAsset('request_page', dataUrl)).id

  /** The copy that is kept, and the small one. False when nobody wants them any more. */
  const keepPicture = async (requestId: string, pageId: string, { dataUrl, thumb }: PageCopy): Promise<boolean> => {
    const assetId = await store(dataUrl)
    const kept = await change(requestId, new Map([[pageId, { assetId, thumb }]]))
    if (kept === null) await deps.discard(assetId)
    return kept !== null
  }

  /** What the picture asks for, beside the reading of its words and never waited for by it. */
  const seek = (requestId: string, pageId: string, picture: Blob, again = false): void =>
    asking.add(async () => {
      const there = together(deps.actions().now()).find((held) => held.id === deps.homeOf(requestId))
      const at = there?.pages.findIndex((page) => page.id === pageId) ?? -1
      const page = there?.pages[at]
      if (there === undefined || page === undefined) return
      const [first] = there.pages.flatMap((held, index) => (held.fingerprint === page.fingerprint ? [index] : []))
      const key = page.fingerprint === undefined ? undefined : `${page.fingerprint}:${at - (first ?? at)}`
      let details: PageDetails
      try {
        details = detailsFrom(await seenOn(picture, key, again))
      } catch (cause) {
        details = { state: 'unread', why: cause instanceof NotReadOnline ? cause.reason : 'failed' }
      }
      await change(requestId, new Map([[pageId, { details }]]))
    })

  const look = (requestId: string, pageId: string, dataUrl: string, from?: Blob, printed = ''): void => {
    // Its turn may be a while: until then it says it is next in line.
    setProgress(pageId, undefined)
    reading.add(async () => {
      // Deleted while it waited: nobody wants it read.
      const home = deps.homeOf(requestId)
      const there = together(deps.actions().now()).find((held) => held.id === home)
      if (there?.pages.some((page) => page.id === pageId) !== true) return
      setProgress(pageId, OPENED)
      try {
        const seen = await readPicture(dataUrl, from, (fraction) => setProgress(pageId, fraction))
        // What little a scan did carry is kept too, and is searched with the rest.
        const text = [seen.text, printed].filter((part) => part !== '').join('\n')
        // A scanner's stamp is not the page having been read.
        const page = seen.reading === 'blank' && text !== '' ? { text } : { ...seen, text }
        // These are for searching. What it asks for is `seek`'s to say, and a person's to agree to.
        const updated = await change(requestId, new Map([[pageId, read(page)]]), printed)
        if (updated !== null && page.unsure === true) second(requestId, pageId, dataUrl, from)
      } catch (cause) {
        await failed(requestId, pageId, cause)
      } finally {
        setProgress(pageId, undefined)
      }
    })
  }

  /** Behind every first look: nobody should wait for one page's doubtful words. */
  const second = (requestId: string, pageId: string, dataUrl: string, from?: Blob): void =>
    reading.add(async () => {
      const also = await lookAgain(dataUrl, from)
      await change(requestId, new Map([[pageId, { ...(also === '' ? {} : { also }), unsure: undefined }]]))
    }, true)

  /** Every page's words at once, then the pictures, each written as it comes. */
  const pdf = async (requestId: string, held: readonly RequestPage[], bytes: Uint8Array): Promise<void> => {
    const [first] = held
    if (first === undefined) return
    let open: Awaited<ReturnType<typeof openPdf>>
    try {
      open = await openPdf(bytes)
    } catch (cause) {
      const why = cause instanceof Error ? cause.name : ''
      const state = why === 'PasswordException' ? 'locked' : why === 'InvalidPDFException' ? 'unreadable' : 'failed'
      await change(requestId, new Map([[first.id, { text: '', reading: state }]]), '')
      return
    }
    const idOf = (index: number): string => held[index]?.id ?? `${first.id}_${index + 1}`
    const wordsOf = ({ text, words, scanned }: PdfPage) =>
      scanned ? { text, reading: 'waiting' as const, details: WAITING } : read({ text, words: placeWords(text, words) })
    // One that has its picture is read from that, or has been.
    const waiting = held.filter((page) => page.assetId === undefined && readingOf(page) !== 'read')
    const typed = open.pages.filter((page) => !page.scanned).map((page) => page.text)
    const found = await change(
      requestId,
      new Map(waiting.flatMap((page) => {
        const words = open.pages[held.indexOf(page)]
        return words === undefined ? [] : [[page.id, wordsOf(words)] as const]
      })),
      typed.join('\n'),
      // The rest of the pages go after the last one there was.
      (page) =>
        page.id !== held.at(-1)?.id
          ? []
          : open.pages.slice(held.length).map((words, at) => ({
              ...(wordsOf(words) as ReadPage),
              id: idOf(held.length + at),
              addedAt: first.addedAt,
              ...(page.file === undefined ? {} : { file: page.file }),
              ...(first.fingerprint === undefined ? {} : { fingerprint: first.fingerprint }),
            })),
    )
    if (found === null && waiting.length > 0) return open.close()

    drawing.add(async () => {
      let ready = new Map<string, { assetId: string; thumb: string }>()
      const write = async (): Promise<boolean> => {
        const batch = ready
        ready = new Map()
        if (batch.size === 0) return true
        const kept = await change(requestId, batch)
        if (kept === null) await Promise.all([...batch.values()].map(({ assetId }) => deps.discard(assetId)))
        return kept !== null
      }
      const scans: (() => void)[] = []
      let asked = 0
      try {
        for (const [index, page] of open.pages.entries()) {
          if (held[index]?.assetId !== undefined) continue
          const id = idOf(index)
          const picture = await open.picture(index)
          const { dataUrl, thumb, made } = await pageCopy(picture, true)
          ready.set(id, { assetId: await store(dataUrl), thumb })
          if (page.scanned) {
            scans.push(() => {
              look(requestId, id, dataUrl, made, page.text)
              asked += 1
              if (asked <= MOST_ASKED) seek(requestId, id, made ?? blobOf(dataUrl))
              else void change(requestId, new Map([[id, { details: { state: 'unread', why: 'many' } }]]))
            })
          }
          if (index > 0 && !page.scanned && ready.size < TOGETHER) continue
          if (!(await write())) return
          for (const scan of scans.splice(0)) scan()
        }
        await write()
      } catch (cause) {
        // The words are safe. A scan that could not be drawn cannot be read.
        await write()
        const lost = open.pages.flatMap((page, index) => (page.scanned && held[index]?.assetId === undefined ? [idOf(index)] : []))
        const stored = await deps.actions().updateRequest(deps.homeOf(requestId), (now) => ({
          pages: now.pages.map((page) =>
            lost.includes(page.id) && page.assetId === undefined ? { ...page, reading: 'failed' as const, details: { state: 'unread' as const, why: 'failed' } } : page,
          ),
        }))
        console.warn('A PDF was not all drawn:', cause, stored?.number)
      } finally {
        open.close()
      }
    })
  }

  const other = async (requestId: string, pageId: string, bytes: Uint8Array): Promise<void> => {
    const page = await readOther(bytes)
    await change(requestId, new Map([[pageId, read(page)]]), page.text)
  }

  const fileOn = async (requestId: string, pageId: string, file: Blob, name: string, type: string, packed = false): Promise<RequestPage | undefined> => {
    const assetId = await store(await dataUrlOf(file))
    const kept = await change(requestId, new Map([[pageId, { file: { name, type, assetId, ...(packed ? { packed } : {}) } }]]))
    if (kept === null) await deps.discard(assetId)
    return kept?.pages.find((page) => page.id === pageId)
  }

  /** Everything went wrong at once: the page says so, and so does the screen. */
  const failed = async (requestId: string, pageId: string, cause: unknown): Promise<void> => {
    deps.onProblem(requestId, cause)
    await inTime(change(requestId, new Map([[pageId, { reading: 'failed' }]])), KEEP_MS)
  }

  /**
   * ALL AT ONCE: made small once, and then kept, drawn small and read from that
   * one copy, side by side. The full-size photo is opened the one time.
   *
   * 'stuck' is a picture that did not open in time, and may the next time.
   */
  const land = async (requestId: string, pageId: string, file: Blob): Promise<'done' | 'stuck' | 'not a picture'> => {
    let copy: PageCopy
    try {
      copy = await inTime(pageCopy(file, true), KEEP_MS)
    } catch (cause) {
      return cause instanceof TookTooLong ? 'stuck' : 'not a picture'
    }
    // A small one is read from what came: packing it again blurs small letters.
    look(requestId, pageId, copy.dataUrl, copy.smaller ? copy.made : file)
    seek(requestId, pageId, copy.smaller ? (copy.made ?? file) : file)
    await inTime(keepPicture(requestId, pageId, copy), KEEP_MS)
    return 'done'
  }

  return {
    keep(requestId, pageId, file, bytes) {
      holdOpen(pageId, true)
      setProgress(pageId, LANDED)
      keeping.add(async () => {
        try {
          const kind = kindOf(bytes, file.type)
          let stuck = false
          if (kind === 'picture') {
            const went = await land(requestId, pageId, file)
            if (went === 'done') return
            stuck = went === 'stuck'
            // Nothing here can draw it: kept as the file it came as.
            dropFile(pageId)
          }
          setProgress(pageId, undefined)
          // Small before it goes anywhere. A picture nothing can open yet stays whole: it may the next time.
          const small = kind === 'pdf' ? await smallPdf(new Uint8Array(bytes)) : kind === 'other' ? await packedFile(bytes) : null
          const page = await fileOn(
            requestId,
            pageId,
            small === null || small.length === bytes.length ? file : new Blob([small], { type: kind === 'pdf' ? 'application/pdf' : 'application/gzip' }),
            nameOf(file),
            kind === 'pdf' ? 'application/pdf' : file.type,
            kind === 'other' && small !== null,
          )
          holdOpen(pageId, false)
          if (page === undefined) return
          if (stuck) await change(requestId, new Map([[pageId, { reading: 'failed' }]]))
          else if (kind === 'pdf') await pdf(requestId, [page], bytes)
          else await other(requestId, pageId, bytes)
        } catch (cause) {
          setProgress(pageId, undefined)
          await failed(requestId, pageId, cause)
        } finally {
          holdOpen(pageId, false)
        }
      })
    },

    ask(requestId, page) {
      keeping.add(async () => {
        const picture = page.assetId === undefined ? null : await deps.assetOf(page.assetId)
        if (picture === null) return void (await change(requestId, new Map([[page.id, { details: { state: 'unread', why: 'failed' } }]])))
        seek(requestId, page.id, blobOf(picture.dataUrl), true)
      })
    },

    resume(requestId, page) {
      keeping.add(async () => {
        try {
          const picture = page.assetId === undefined ? null : await deps.assetOf(page.assetId)
          if (picture !== null) {
            if (page.reading === 'waiting') look(requestId, page.id, picture.dataUrl, undefined, page.text)
            else if (page.unsure === true) second(requestId, page.id, picture.dataUrl)
            if (page.details?.state === 'waiting') seek(requestId, page.id, blobOf(picture.dataUrl))
            return
          }
          const original = page.file?.assetId === undefined ? null : await deps.assetOf(page.file.assetId)
          // Closed before it was kept: nothing is left to read, and the page says so.
          if (original === null) return void (await change(requestId, new Map([[page.id, { reading: 'failed' }]])))
          const bytes = await fileBytes(original.dataUrl, page.file)
          const kind = kindOf(bytes, page.file?.type ?? '')
          if (kind === 'picture') {
            // One that would not open when it came. The original is kept until it has.
            setProgress(page.id, LANDED)
            const went = await land(requestId, page.id, new Blob([bytes], { type: page.file?.type ?? '' }))
            if (went !== 'done') setProgress(page.id, undefined)
            if (went === 'stuck') return void (await change(requestId, new Map([[page.id, { reading: 'failed' }]])))
            if (went === 'done') {
              await change(requestId, new Map([[page.id, { file: undefined }]]))
              return await deps.discard(original.id)
            }
          }
          if (kind !== 'pdf') return await other(requestId, page.id, bytes)
          let pages: readonly RequestPage[] = []
          await deps.actions().updateRequest(deps.homeOf(requestId), (stored) => {
            pages = stored.pages.filter((held) => held.file?.assetId === page.file?.assetId)
            return null
          })
          await pdf(requestId, pages, bytes)
        } catch (cause) {
          await failed(requestId, page.id, cause)
        }
      })
    },
  }
}
