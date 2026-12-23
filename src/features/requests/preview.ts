/**
 * WHAT A REQUEST LOOKS LIKE FROM OUTSIDE — a picture, or the words it came as.
 *
 * One answer for the gallery, the tiles, the request screen and the viewer,
 * so none of them can draw an empty box where another draws a page. In order:
 * the small picture made when the page was added; the full one, for a page
 * older than thumbnails; the words read off it or pasted in.
 */

import type { PageFile, RequestPage, RequestRecord } from '../../domain/requests/types'

export type Preview =
  | { readonly kind: 'image'; readonly src: string; readonly page?: RequestPage }
  | { readonly kind: 'text'; readonly text: string; readonly page?: RequestPage }

/** What a file with no picture of its own is called: its name, and what it is. */
export const fileTitle = (file: PageFile, unnamed: string): string => {
  const kind = /\.([a-z\d]{1,5})$/i.exec(file.name)?.[1] ?? file.type.split('/').pop() ?? ''
  const name = file.name === '' ? unnamed : file.name
  return kind === '' ? name : `${name}\n${kind.toUpperCase()}`
}

export type ImageOf = (assetId: string) => string | undefined

/** One page at full size: what the viewer and the request screen draw. */
export function fullPage(page: RequestPage, imageOf: ImageOf, missing: string, unnamed = ''): Preview {
  const src = page.assetId === undefined ? undefined : imageOf(page.assetId)
  if (src !== undefined) return { kind: 'image', src, page }
  if (page.assetId === undefined && page.file !== undefined) {
    const title = fileTitle(page.file, unnamed)
    return { kind: 'text', text: page.text.trim() === '' ? title : `${title}\n\n${page.text}`, page }
  }
  // A picture that is gone says so, and then says what had been read off it.
  const words = page.text.trim()
  if (page.assetId === undefined && words !== '') return { kind: 'text', text: page.text, page }
  return { kind: 'text', text: words === '' ? missing : `${missing}\n\n${words}` }
}

/** The whole request in one small space. */
export function previewOf(request: RequestRecord, imageOf: ImageOf, missing: string, unnamed = ''): Preview {
  const first = request.pages[0]
  if (first?.thumb !== undefined) return { kind: 'image', src: first.thumb }
  if (first !== undefined) return fullPage(first, imageOf, missing, unnamed)
  // Pasted before pasted words were kept as a page: show what was read.
  const lines = request.lineItems.map((line) => line.description).filter((line) => line !== '')
  const text = [request.buyerReference, ...lines].filter(Boolean).join('\n')
  return { kind: 'text', text: text === '' ? request.number : text }
}
