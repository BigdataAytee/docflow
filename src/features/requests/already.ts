/**
 * IS IT HERE ALREADY? (owner, 30 Dec 2026: nothing is kept twice.) Asked of
 * whatever comes in, by whichever way, before it becomes a second record.
 *
 * `same` is certain: the same words, or the same number asking for the same
 * things. `maybe` is for a person to say: one number and other things may be
 * its second page, and the same things with no number may be asked for again.
 */
import { sameReference } from '../../domain/requests/duplicates'
import { isOrder, looksLikeOrder, orderNumberIn, orderNumberOn } from '../../domain/requests/order'
import type { RequestLine, RequestRecord } from '../../domain/requests/types'
import { itemsOf, offeredOn } from './details'
import { readRfq } from './rfq'

export interface Paper {
  /** Letters and figures only: how it was laid out says nothing. */
  readonly words: string
  readonly number: string
  readonly goods: readonly string[]
  readonly buyer: string
  readonly customerId?: string | undefined
  /** Undefined where nobody knows. */
  readonly order?: boolean | undefined
}
export interface Held {
  readonly request: RequestRecord
  readonly sure: boolean
}

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const goodsOf = (lines: readonly RequestLine[]): string[] => lines.map((line) => `${line.quantityMilli}:${plain(line.itemNumber || line.description)}`)

const seen = new WeakMap<RequestRecord, Paper>()
export function paperOf(request: RequestRecord): Paper {
  const held = seen.get(request)
  if (held !== undefined) return held
  const order = isOrder(request)
  const offered = offeredOn(request)
  const paper: Paper = {
    words: plain(request.pages.map(({ typed, text }) => typed || text).join('\n')),
    number: order ? orderNumberOn(request) : request.buyerReference?.trim() || offered?.buyerReference || '',
    goods: goodsOf(itemsOf(request)),
    buyer: plain(request.buyerName || offered?.buyerName || ''),
    customerId: request.customerId,
    order,
  }
  seen.set(request, paper)
  return paper
}
/** Out of the words of something that is not kept yet. */
export function paperIn(words: string): Paper {
  const order = looksLikeOrder(words)
  const { buyerReference, buyerName, lineItems } = readRfq(words)
  return { words: plain(words), number: (order ? orderNumberIn(words) : buyerReference) ?? '', goods: goodsOf(lineItems), buyer: plain(buyerName ?? ''), order: order ? true : undefined }
}

const ORDER = /^(l?po|local purchase order|purchase order)(?![a-z])[\s.:#-]*/i
const ENQUIRY = /^(rfq|rfp|rfi|itt|itb|pr|tender)(?![a-z])/i
function sameNumber(a: Paper, b: Paper): boolean {
  if (a.number === '' || b.number === '') return false
  if (a.order !== true && b.order !== true) return sameReference(a.number, b.number)
  return ![a, b].some(({ number }) => ENQUIRY.test(number)) && sameReference(a.number.replace(ORDER, ''), b.number.replace(ORDER, ''))
}
const within = (some: readonly string[], all: readonly string[]): boolean => some.every((each) => all.includes(each))

/** Fewer letters than this are "ok" and "see attached", which anybody sends. */
const LEAST_WORDS = 20
/** A short number is one that two customers can both have. */
const LONG = 5

export function likeness(a: Paper, b: Paper): 'same' | 'maybe' | null {
  // An enquiry and the order that answers it are two papers.
  if (a.order !== undefined && b.order !== undefined && a.order !== b.order) return null
  if (a.customerId !== undefined && b.customerId !== undefined && a.customerId !== b.customerId) return null
  if (a.words.length >= LEAST_WORDS && a.words === b.words) return 'same'
  const strangers = a.buyer !== '' && b.buyer !== '' && !a.buyer.includes(b.buyer) && !b.buyer.includes(a.buyer)
  const goods = a.goods.length > 0 && b.goods.length > 0 && (within(a.goods, b.goods) || within(b.goods, a.goods))
  if (sameNumber(a, b)) {
    const isLong = a.number.replace(/\D/g, '').length >= LONG
    if (strangers && !isLong) return null
    return goods && !strangers && (isLong || (a.buyer !== '' && b.buyer !== '')) ? 'same' : 'maybe'
  }
  if (a.number !== '' && b.number !== '') return null
  return !strangers && goods && a.goods.length > 1 && a.goods.length === b.goods.length ? 'maybe' : null
}

/** The one it is, or could be. What is certain comes before what is likely, whatever order they came in. */
export function heldAlready(paper: Paper, all: readonly RequestRecord[]): Held | undefined {
  let maybe: RequestRecord | undefined
  for (const request of all) {
    const is = likeness(paper, paperOf(request))
    if (is === 'same') return { request, sure: true }
    if (is === 'maybe') maybe ??= request
  }
  return maybe === undefined ? undefined : { request: maybe, sure: false }
}
