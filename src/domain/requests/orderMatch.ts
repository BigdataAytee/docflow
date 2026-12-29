/**
 * WHICH REQUEST A PURCHASE ORDER ANSWERS (owner, 29 Dec 2026).
 *
 * Worked out here from what both papers say, each time they are looked at, so
 * one that comes in after the other still finds it. The number of the request,
 * or of the quotation given for it, settles it. Without one, it is what was
 * ordered and who ordered it, and only where one request is clearly the one:
 * otherwise the likely ones are shown and a person says. What they say stands.
 */
import { isOrder, saidFor } from './order'
import type { FoundOnPage, RequestLine, RequestRecord } from './types'

export interface Asked {
  readonly requestId: string
  readonly score: number
}
export interface Match {
  /** The one it is for, when that is known. */
  readonly of?: string
  /** Somebody said so, or said it is for none. */
  readonly said: boolean
  /** Those it could be, the likeliest first, when it is not known. */
  readonly likely: readonly string[]
}
interface Answer {
  readonly id: string
  readonly type: string
  readonly status: string
  readonly issuedReference?: string | null | undefined
}

const CERTAIN = 100
const SURE = 65
const LIKELY = 25
/** So much better than the next, or nobody can say which. */
const CLEAR = 15
const SHOWN = 3

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const KIND = /^(?:rfq|rfp|rfi|itt|itb|pr|tender|ref|enquiry|inquiry)?(?:no|num|number)?(?=\d)/
/** Told apart from a year or a quantity. */
const telling = (number: string): boolean => /\d/.test(number) && number.length >= 4 && !/^(19|20)\d\d$/.test(number)
/** A number as it may be written: with its word, without, and without its noughts. */
function ways(said: string): readonly string[] {
  const whole = plain(said)
  const bare = whole.replace(KIND, '')
  return [...new Set([whole, bare, /^\d+$/.test(bare) ? bare.replace(/^0+/, '') : bare])].filter(telling)
}
const COMMON = new Set(['the', 'and', 'for', 'with', 'from', 'type', 'size', 'pcs', 'nos', 'set', 'sets', 'unit', 'units', 'item', 'items', 'qty', 'each', 'new', 'per'])
const single = (word: string): string => (/^\p{L}{4,}s$/u.test(word) && !word.endsWith('ss') ? word.slice(0, -1) : word)
const wordsIn = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(single)
/** What its name is made of. */
const tellingWords = (line: RequestLine): string[] => [...new Set(wordsIn(line.name ?? line.description))].filter((word) => (word.length > 2 || /\d/.test(word)) && !COMMON.has(word))

const foundOn = (record: RequestRecord): readonly FoundOnPage[] => record.pages.flatMap(({ details }) => (details?.state === 'offered' ? [details.found] : []))
const linesOf = (record: RequestRecord): readonly RequestLine[] => (record.lineItems.length > 0 ? record.lineItems : foundOn(record).flatMap(({ lineItems }) => lineItems))
const buyerOf = (record: RequestRecord): string => plain(record.buyerName || foundOn(record).find(({ buyerName }) => buyerName !== undefined)?.buyerName || '').replace(/(limited|ltd|plc|inc|llc)$/, '')

interface Order {
  /** Every number and word on it, as `ways` writes them. */
  readonly tokens: ReadonlySet<string>
  readonly words: ReadonlySet<string>
  /** All of it with nothing between, for a number written with spaces. */
  readonly run: string
  readonly buyer: string
}
const onOrder = new WeakMap<RequestRecord, Order>()
function read(order: RequestRecord): Order {
  const held = onOrder.get(order)
  if (held !== undefined) return held
  const found = foundOn(order)
  const all = [
    ...order.pages.flatMap(({ typed, text, also }) => [typed ?? '', text, also ?? '']),
    order.buyerReference ?? '',
    ...found.map(({ buyerReference }) => buyerReference ?? ''),
    ...[...order.lineItems, ...found.flatMap(({ lineItems }) => lineItems)].map((line) => `${line.itemNumber ?? ''} ${line.description}`),
  ].join('\n')
  const tokens = new Set<string>()
  for (const piece of all.split(/[\s,;:|()[\]#]+/)) {
    for (const way of ways(piece)) tokens.add(way)
    // `REF/080743`, `QUO-0007/REV1`: the parts of it too, where each could stand alone.
    for (const part of piece.split(/[/]/)) for (const way of ways(part)) tokens.add(way)
  }
  const made = { tokens, words: new Set(wordsIn(all)), run: plain(all), buyer: buyerOf(order) }
  onOrder.set(order, made)
  return made
}

interface Enquiry {
  readonly numbers: readonly string[]
  readonly spaced: boolean
  readonly lines: readonly { readonly number: readonly string[]; readonly words: readonly string[] }[]
  readonly buyer: string
}
const onRequest = new WeakMap<RequestRecord, Enquiry>()
function asked(request: RequestRecord): Enquiry {
  const held = onRequest.get(request)
  if (held !== undefined) return held
  const reference = request.buyerReference?.trim() || foundOn(request).find(({ buyerReference }) => buyerReference !== undefined)?.buyerReference || ''
  const made = {
    numbers: ways(reference),
    spaced: /\d\s+\d/.test(reference),
    lines: linesOf(request).map((line) => ({ number: ways(line.itemNumber ?? ''), words: tellingWords(line) })),
    buyer: buyerOf(request),
  }
  onRequest.set(request, made)
  return made
}

const sameBuyer = (one: string, other: string): boolean => one.length > 2 && other.length > 2 && (one.startsWith(other) || other.startsWith(one))

function scoreOf(order: RequestRecord, request: RequestRecord, quoted: string | undefined): number {
  const [on, of] = [read(order), asked(request)]
  if (of.numbers.some((number) => on.tokens.has(number) || (of.spaced && number.length > 5 && on.run.includes(number)))) return CERTAIN
  if (quoted !== undefined && ways(quoted).some((number) => on.tokens.has(number))) return CERTAIN
  let [parts, lines] = [0, 0]
  for (const { number, words } of of.lines) {
    const byNumber = number.some((one) => on.tokens.has(one))
    if (byNumber) parts += 1
    if (byNumber || (words.length > 1 && words.every((word) => on.words.has(word)))) lines += 1
  }
  const known = order.customerId !== undefined && request.customerId !== undefined
  const same = known ? order.customerId === request.customerId : sameBuyer(on.buyer, of.buyer)
  const other = known && !same
  return (lines / Math.max(1, of.lines.length)) * 40 + (parts > 1 ? 25 : parts * 15) + (same ? 25 : other ? -30 : 0)
}

/** For one order. `requests` are the enquiries alone. */
export function matchOrder(order: RequestRecord, requests: readonly RequestRecord[], quotations: ReadonlyMap<string, Answer>): Match {
  const said = saidFor(order)
  if (said === '') return { said: true, likely: [] }
  // The one they said may have been deleted since: then it is looked for again.
  if (said !== undefined && requests.some(({ id }) => id === said)) return { of: said, said: true, likely: [] }
  const near = requests
    .map((request): Asked => {
      const answer = request.quotationId === undefined ? undefined : quotations.get(request.quotationId)
      return { requestId: request.id, score: scoreOf(order, request, answer === undefined || answer.status === 'void' ? undefined : (answer.issuedReference ?? undefined)) }
    })
    .filter(({ score }) => score >= LIKELY)
    .sort((a, b) => b.score - a.score)
  const [first, second] = near
  if (first !== undefined && first.score >= SURE && first.score - (second?.score ?? 0) >= CLEAR) return { of: first.requestId, said: false, likely: [] }
  return { said: false, likely: near.slice(0, SHOWN).map(({ requestId }) => requestId) }
}

/** Our own quotation, where its number is on an order that no request was found for. */
export function quotedOn<Q extends Answer>(order: RequestRecord, quotations: readonly Q[]): Q | undefined {
  const { tokens } = read(order)
  const on = quotations.filter(({ status, issuedReference }) => status !== 'void' && telling(plain(issuedReference ?? '')) && tokens.has(plain(issuedReference ?? '')))
  return on.length === 1 ? on[0] : undefined
}

export interface OrderLinks {
  /** By the order. */
  readonly matches: ReadonlyMap<string, Match>
  /** By the request: the orders it has had. */
  readonly ordersOf: ReadonlyMap<string, readonly RequestRecord[]>
}

/** The last answer: a list asks it once for every row. */
let last: { readonly of: readonly unknown[]; readonly links: OrderLinks } | undefined
export function orderLinks(orders: readonly RequestRecord[], requests: readonly RequestRecord[], documents: readonly Answer[]): OrderLinks {
  if (last?.of[0] === orders && last.of[1] === requests && last.of[2] === documents) return last.links
  const links = worked(orders, requests, documents)
  last = { of: [orders, requests, documents], links }
  return links
}

function worked(orders: readonly RequestRecord[], requests: readonly RequestRecord[], documents: readonly Answer[]): OrderLinks {
  const matches = new Map<string, Match>()
  const ordersOf = new Map<string, RequestRecord[]>()
  if (orders.length === 0) return { matches, ordersOf }
  const quotations = new Map(documents.filter(({ type }) => type === 'quotation').map((one) => [one.id, one]))
  for (const order of orders.filter(isOrder)) {
    const match = matchOrder(order, requests, quotations)
    matches.set(order.id, match)
    if (match.of !== undefined) ordersOf.set(match.of, [...(ordersOf.get(match.of) ?? []), order])
  }
  return { matches, ordersOf }
}
