/**
 * A PURCHASE ORDER: what a customer sends when they have said yes (owner,
 * 29 Dec 2026). It arrives as an enquiry does, any file, dropped in, so it is
 * kept as one is, with a mark on a page that says what it is
 * (`RequestPage.order`). A mark and not a table: nobody has a database to change.
 *
 * Which request it answers is in `orderMatch.ts`.
 */
import type { RequestPage, RequestPatch, RequestRecord } from './types'

type Paged = Pick<RequestRecord, 'pages'>

export const isOrder = ({ pages }: Paged): boolean => pages.some((page) => page.order !== undefined)

/** The request somebody said it is for; '' where they said it is for none of them. */
export const saidFor = ({ pages }: Paged): string | undefined => pages.find((page) => page.order?.of !== undefined)?.order?.of

/** The two lists somebody sees, out of the one that is kept. */
export interface Apart {
  readonly requests: readonly RequestRecord[]
  readonly orders: readonly RequestRecord[]
}
const apartBy = new WeakMap<readonly RequestRecord[], Apart>()
export function apart(all: readonly RequestRecord[]): Apart {
  const held = apartBy.get(all)
  if (held !== undefined) return held
  const orders = all.filter(isOrder)
  const made = orders.length === 0 ? { requests: all, orders } : { requests: all.filter((each) => !isOrder(each)), orders }
  apartBy.set(all, made)
  return made
}
/** Both, for whoever is looking for one by its id or its bytes. */
export const together = ({ requests, orders }: Apart): readonly RequestRecord[] => (orders.length === 0 ? requests : [...requests, ...orders])

const LABEL = String.raw`\b(?:(local\s+purchase\s+order|l\.?\s?p\.?\s?o\.?)|purchase\s+order|p\.?\s?o\.?|order)(?![a-z])`
const NUMBERED = new RegExp(`${LABEL}[\\s.]*((?:no|number|num|ref|reference)\\b\\.?|#|№|:)?[\\s.:#|–-]*(?=\\S*\\d)([a-z\\d](?:[a-z\\d/_-]|\\.(?=\\d))*)`, 'gi')
const DAY = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})$/

/** `PO 4500012345`, as people say it. */
export const asOrder = (number: string, local = false): string => {
  const plain = number.trim()
  return plain === '' || /^(l?po|purchase order)(?![a-z])/i.test(plain) ? plain : `${local ? 'LPO' : 'PO'} ${plain}`
}

/** The order's own number, where the words say plainly that it is one. */
export function orderNumberIn(words: string): string | undefined {
  for (const [whole, local, marker, said = ''] of words.matchAll(NUMBERED)) {
    // Cut off at a dash, or a day, or no number at all: a piece of something else.
    if (!/\d/.test(said) || /[-/_]$/.test(said) || DAY.test(said)) continue
    // "Order 20 bags": said in passing, only what can hardly be how many.
    if (marker === undefined && (/^order/i.test(whole) || !/^0\d|\d{4}/.test(said))) continue
    return asOrder(said, local !== undefined)
  }
  return undefined
}

/** Headed as one. An enquiry that mentions one, or says it is not one, is not. */
export function looksLikeOrder(words: string): boolean {
  const top = words.split('\n').map((line) => line.trim()).filter((line) => line !== '').slice(0, 15)
  if (top.some((line) => /^\W*request\s+for\s+\w+/i.test(line))) return false
  return top.some((line) => /^\W*(?:local\s+)?purchase\s+order(?!\s+(?:will|is|must|shall|to\b))/i.test(line) || /(?:^|\s)(?:LOCAL )?PURCHASE ORDER(?:\s|$)/.test(line))
}

const wordsOf = ({ pages }: Paged): string => pages.map(({ typed, text }) => [typed ?? '', text].join('\n')).join('\n')

const seen = new WeakMap<readonly RequestPage[], string>()
/** Its own number, as somebody put it or as it was read. '' where there is none. */
export function orderNumberOn(order: Pick<RequestRecord, 'pages' | 'buyerReference'>): string {
  const said = order.buyerReference?.trim()
  if (said) return said
  let read = seen.get(order.pages)
  if (read === undefined) {
    const offered = order.pages
      .map((page) => (page.details?.state === 'offered' ? page.details.found.buyerReference : undefined))
      .find((number) => number !== undefined && !/^(rfq|rfp|rfi|pr)(?![a-z])/i.test(number))
    read = orderNumberIn(wordsOf(order)) ?? (offered === undefined ? '' : asOrder(offered))
    seen.set(order.pages, read)
  }
  return read
}
/** What an order is called: that, or ours. */
export const orderTitle = (order: Pick<RequestRecord, 'number' | 'pages' | 'buyerReference'>): string =>
  orderNumberOn(order) || order.number.replace(/^REQ(?=-)/, 'PO')

/** Marked as an order, or unmarked. What somebody typed as its name stays; what was read off it is read again. */
export function turned(request: RequestRecord, into: 'order' | 'request', numberIn: (words: string) => string | undefined): RequestPatch {
  const named = request.pages.some((page) => page.called === true)
  return {
    pages: request.pages.map((page, index) => {
      const { order: _was, ...rest } = page
      return into === 'order' && index === 0 ? { ...rest, order: {} } : rest
    }),
    ...(named ? {} : { buyerReference: (into === 'order' ? orderNumberIn : numberIn)(wordsOf(request)) ?? '' }),
  }
}

/** Somebody says which request it is for, or that it is for none ('' ), or takes it back (undefined). */
export const pinned = (order: RequestRecord, of: string | undefined): RequestPatch => ({
  pages: order.pages.map((page) => {
    if (page.order === undefined) return page
    const { of: _was, ...rest } = page.order
    return { ...page, order: of === undefined ? rest : { ...rest, of } }
  }),
})

/** Billed and delivered some other way, somebody says: nothing more is asked for it. Or taken back. */
export const finished = (order: RequestRecord, done: boolean): RequestPatch => ({
  pages: order.pages.map((page) => {
    if (page.order === undefined) return page
    const { done: _was, ...rest } = page.order
    return { ...page, order: done ? { ...rest, done: true } : rest }
  }),
})
export const isFinished = ({ pages }: Paged): boolean => pages.some((page) => page.order?.done === true)
