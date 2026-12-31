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
