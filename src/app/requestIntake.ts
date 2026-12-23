/** From something read (`features/requests/files`) to pages ready to be stored. */

import { fingerprintOf } from '../domain/requests/fingerprint'
import type { RequestPage } from '../domain/requests/types'
import { blobOf, thumbOf } from '../features/photos/resize'
import { land, readPicture, type OnPage } from '../features/requests/files/land'
import type { Landed } from '../features/requests/ingest'

type Store = (dataUrl: string) => Promise<{ id: string }>

/** The images go to the asset store, the row keeps the words. */
export async function pagesOf(
  landed: Landed,
  store: Store,
  at: string,
  fingerprint: string | undefined,
): Promise<RequestPage[]> {
  const kept = landed.file === undefined ? undefined : await store(landed.file.dataUrl)
  const pages: RequestPage[] = []
  for (const [index, page] of (landed.pages ?? [landed]).entries()) {
    const asset = page.dataUrl === undefined ? undefined : await store(page.dataUrl)
    // Made here, once, so the gallery never has to. A page that cannot be drawn
    // small is still a page: the list falls back to the full one.
    const thumb = page.dataUrl === undefined ? undefined : await thumbOf(page.dataUrl).catch(() => undefined)
    pages.push({
      id: `pg_${asset?.id ?? `${at}_${index}`}`,
      ...(asset === undefined ? {} : { assetId: asset.id }),
      ...(thumb === undefined ? {} : { thumb }),
      ...(landed.file === undefined || kept === undefined
        ? {}
        : { file: { name: landed.file.name, type: landed.file.type, assetId: kept.id } }),
      // ALL of it, exactly as read. The fields are a convenience taken from
      // this; the search runs over this.
      text: page.text,
      ...(page.also === undefined ? {} : { also: page.also }),
      ...(page.words === undefined ? {} : { words: page.words }),
      ...(page.reading === undefined ? {} : { reading: page.reading }),
      ...(fingerprint === undefined ? {} : { fingerprint }),
      addedAt: at,
    })
  }
  return pages
}

/** The hash the duplicate check compares: the bytes, or the pasted words. */
export const printOf = async (landed: Landed): Promise<string | undefined> =>
  (await fingerprintOf(landed.file?.dataUrl ?? landed.dataUrl ?? encodeURIComponent(landed.text))) ?? undefined

export interface Reread {
  readonly pages: readonly RequestPage[]
  readonly landed: Landed
  /** The pages these take the place of. */
  readonly instead: readonly string[]
}

/** One more try at a page that was not read. Null when what it came from is gone. */
export async function readAgain(
  page: RequestPage,
  all: readonly RequestPage[],
  dataUrlOf: (assetId: string) => string | undefined,
  store: Store,
  onPage: OnPage,
): Promise<Reread | null> {
  const at = new Date().toISOString()
  const picture = page.assetId === undefined ? undefined : dataUrlOf(page.assetId)
  if (picture !== undefined) {
    const { text, also, words, reading } = await readPicture(picture)
    const { reading: _was, words: _where, also: _also, ...rest } = page
    const next = {
      ...rest,
      text,
      ...(also === undefined ? {} : { also }),
      ...(words === undefined ? {} : { words }),
      ...(reading === undefined ? {} : { reading }),
    }
    return { pages: [next], landed: { text }, instead: [page.id] }
  }
  const fileId = page.file?.assetId
  const original = fileId === undefined ? undefined : dataUrlOf(fileId)
  if (page.file === undefined || original === undefined) return null
  const landed = await land(blobOf(original), onPage)
  const { file: _again, ...read } = landed
  const pages = await pagesOf(read, store, at, page.fingerprint)
  return {
    pages: pages.map((next) => ({ ...next, ...(page.file === undefined ? {} : { file: page.file }) })),
    landed,
    // Half a PDF may have been read before it stopped; all of it is here now.
    instead: all.filter((held) => held.file?.assetId === fileId).map((held) => held.id),
  }
}

