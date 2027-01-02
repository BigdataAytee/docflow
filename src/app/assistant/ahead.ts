/**
 * LOOKED UP BEFORE ANYBODY ASKS. An enquiry always wants the same two things
 * next: is the buyer in the book, and what did each part go at last time. The
 * app finds both itself and sends them with the enquiry, so a price quoted
 * before is never missed, and a question or two less comes off the day.
 */
import type { Customer } from '../../data/repositories'
import { partNumberOf } from '../../domain/requests/partNumber'
import type { RequestRecord } from '../../domain/requests/types'
import { offeredOn } from '../../features/requests/details'
import { matchCustomer } from '../../features/requests/ingest'
import { readRfq } from '../../features/requests/rfq'
import { wantsOne } from './claims'
import type { ReportAsked } from './counting'
import type { Part } from './past'

/** Past these it is a catalogue, and the assistant looks up what it needs. */
const MOST_PARTS = 40
/** The newest says what it goes at, the one before whether that has moved. */
const EACH = 2

export interface Wanted {
  readonly buyer?: string | undefined
  readonly parts: readonly Part[]
}

/** From the words of a file: the rows a picture was read into, or the ones its own words are in. */
export function wantedIn(text: string): Wanted {
  const rows = [...text.matchAll(/^\d+\.\s*(.*?)\s*\|\s*(.+?)\s*\|/gm)].map(([, number, description]) => partOf(number, description))
  const { buyerName, lineItems } = readRfq(text)
  return {
    buyer: /^Buyer: (.+)$/m.exec(text)?.[1] ?? buyerName,
    parts: rows.length > 0 ? rows : lineItems.map((line) => partOf(line.itemNumber, line.description)),
  }
}
export function wantedOn(request: RequestRecord): Wanted {
  const offered = offeredOn(request)
  return {
    buyer: request.buyerName ?? offered?.buyerName,
    parts: [...request.lineItems, ...(offered?.lineItems ?? [])].map((line) => partOf(line.itemNumber, line.description)),
  }
}
function partOf(code: string | undefined, description = ''): Part {
  const part = partNumberOf({ description, itemNumber: code ?? '' })
  return {
    ...(part === undefined ? {} : { part_number: part.number }),
    ...(part === undefined || !code || code === part.number ? {} : { buyers_code: code }),
    ...(description === '' ? {} : { description }),
  }
}

/** What to send with them, or nothing when there is nothing to say. */
export function foundAhead(
  { buyer, parts }: Wanted,
  customers: readonly Customer[],
  pricesOf: (parts: readonly Part[]) => readonly (Part & { readonly prices: unknown })[],
): string | null {
  const customer = matchCustomer(buyer, customers)
  const priced = parts.length === 0 ? [] : pricesOf(parts.slice(0, MOST_PARTS))
  if (buyer === undefined && priced.length === 0) return null
  return JSON.stringify({
    ...(buyer === undefined ? {} : { buyer: customer === undefined ? `${buyer}: not in the book` : { customer_id: customer.id, name: customer.name } }),
    ...(priced.length === 0
      ? {}
      : {
          priced_before: priced.flatMap(({ prices, ...part }) => (Array.isArray(prices) ? [{ part: part.part_number ?? part.description, prices: prices.slice(0, EACH) as unknown[] }] : [])),
          parts_looked_up: Math.min(parts.length, MOST_PARTS),
        }),
  })
}

const RANKS = /\b(most|top|best|highest|biggest|largest|popular|frequent(?:ly)?|common|often|least|fewest|how many|how much|total)\b/i
/** A day, a number or a name of somebody is for the assistant to put into it. */
const NARROWED = /\d|\b(today|yesterday|tomorrow|days?|weeks?|months?|years?|since|between|before|after|last|latest|recent(?:ly)?|online|price[sd]?|cost)\b/i
const OF: readonly (readonly [ReportAsked['of'], RegExp])[] = [
  ['purchase_orders', /\b(purchase orders?|l?pos?|ordered|orders?)\b/i],
  ['requests', /\b(request(?:s|ed|ing)?|enquir(?:y|ies)|inquir(?:y|ies)|rfqs?|asks?|asked|asking|demand(?:ed)?)\b/i],
  ['invoices', /\b(sell(?:s|ing|ers?)?|sold|sales?|buys?|bought|buyers?|invoices?d?|bills?|billed)\b/i],
  ['quotations', /\b(quot(?:e|es|ed|ations?))\b/i],
  ['expenses', /\b(spend(?:ing)?|spent|expenses?)\b/i],
]
const BY: readonly (readonly [ReportAsked['by'], RegExp])[] = [
  ['customer', /\b(customers?|clients?|who|buyers?|compan(?:y|ies))\b/i],
  ['item', /\b(goods?|items?|products?|parts?|materials?|things?|stock|sellers?)\b/i],
  ['kind', /\b(how many|how much|total|what|on)\b/i],
]
/** What is being counted, where the question plainly says so. Anything else the assistant asks for itself. */
export function reportFor(asked: string): ReportAsked | null {
  if (!RANKS.test(asked) || NARROWED.test(asked) || wantsOne(asked)) return null
  const of = OF.find(([, words]) => words.test(asked))?.[0]
  // The one said first is what they want a list of: "goods customers ask for" is of goods.
  const said = BY.map(([each, words]) => [each, asked.search(words)] as const).filter(([, at]) => at !== -1)
  const by = said.filter(([each]) => each !== 'kind').sort(([, a], [, b]) => a - b)[0]?.[0] ?? said[0]?.[0]
  if (of === undefined || by === undefined || (of === 'expenses' && by !== 'kind')) return null
  return { of, by, ...(/\b(least|fewest)\b/i.test(asked) ? { order: 'least' } : {}) }
}
