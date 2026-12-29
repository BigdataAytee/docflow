/**
 * WHAT A PART SELLS FOR ELSEWHERE, as somebody found it (owner, 29 Dec 2026).
 *
 * The app opens the search and never reads a price for itself: each one here
 * was typed by a person looking at the page. It is kept on the request's own
 * line, with where it came from, the day, and the rate it was turned over at.
 */
import { minorUnitsFor } from '../locale/bank-fields'
import { mulDivRoundHalfUp, PPM } from '../money/money'
import { parseAmount } from '../money/parse'
import type { LineItem } from '../documents/types'
import { nameOf, quotedLineId } from './naming'
import type { RequestLine, RequestRecord } from './types'

export interface FoundPrice {
  readonly id: string
  /** As it was published. */
  readonly minor: number
  readonly currency: string
  /** What it comes to in the business's own money, on that day. */
  readonly homeMinor: number
  readonly home: string
  /** Millionths of the home currency for one of the other. Absent where they are the same. */
  readonly rateMicro?: number
  readonly supplier?: string
  readonly link?: string
  readonly foundOn: string
}

/** What the business asks for one, worked out when it was tapped. */
export interface AskedPrice {
  readonly minor: number
  readonly currency: string
  readonly markupPpm: number
  /** The price it started from, or absent for one quoted before. */
  readonly from?: string
}

/** Six places is finer than any rate anybody quotes. */
export const typedRate = (text: string): number | null => {
  const rate = parseAmount(text, { scale: PPM })
  return rate !== null && rate > 0 ? rate : null
}
export const rateAsTyped = (rateMicro: number): string => (rateMicro >= 10 * PPM ? (rateMicro / PPM).toFixed(2) : String(rateMicro / PPM))

export const inHome = (minor: number, currency: string, home: string, rateMicro: number): number =>
  currency === home ? minor : mulDivRoundHalfUp(minor, rateMicro * minorUnitsFor(home), PPM * minorUnitsFor(currency))

export const withMarkup = (minor: number, markupPpm: number): number => mulDivRoundHalfUp(minor, PPM + markupPpm, PPM)

export const cheapestFirst = (prices: readonly FoundPrice[]): readonly FoundPrice[] => [...prices].sort((a, b) => a.homeMinor - b.homeMinor)

/** Only a web address is ever made something to tap. */
export function webLink(text: string): string | undefined {
  const said = text.trim()
  if (said === '' || /\s/.test(said)) return undefined
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(said) ? said : `https://${said}`)
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : undefined
  } catch {
    return undefined
  }
}

const PART = /\b(?:p\/?n|part\s*(?:no|number))\b[\s.:#-]*([a-z\d][a-z\d./-]*\d[a-z\d./-]*)/i
/** What makes one charger not another. */
const RATING = /\b\d+(?:\.\d+)?\s?(?:v|a|ah|kva|kw|w|hp|bar|psi|mm|cm|kg|rpm|hz)\b/gi

const words = (...parts: readonly string[]): string => parts.map((part) => part.trim()).filter((part) => part !== '').join(' ')

/** What to search for, the best first, and never the customer. */
export function searchesFor(line: RequestLine): readonly string[] {
  const number = line.itemNumber?.trim() || (PART.exec(line.description)?.[1] ?? '')
  const name = words(nameOf(line).split(number === '' ? '\n' : number).join(' ').replace(/[,;–]/g, ' ').replace(/\s+/g, ' '))
  const ratings = [...new Set((line.description.match(RATING) ?? []).map((rating) => rating.trim()))].slice(0, 3).filter((rating) => !name.toLowerCase().includes(rating.toLowerCase()))
  return [...new Set([words(name, number), number, words(name, ...ratings)])].filter((search) => search !== '')
}

export interface Shop {
  readonly id: string
  readonly name: string
  /** What it asks in, so the box starts there. Absent where that is not known. */
  readonly currency?: string
  readonly search: (what: string) => string
}
const at = (address: string) => (what: string): string => address + encodeURIComponent(what)
export const SHOPS: readonly Shop[] = [
  { id: 'google', name: 'Google', search: (what) => at('https://www.google.com/search?q=')(`${what} price`) },
  { id: 'jiji', name: 'Jiji', currency: 'NGN', search: at('https://jiji.ng/search?query=') },
  { id: 'alibaba', name: 'Alibaba', currency: 'USD', search: at('https://www.alibaba.com/trade/search?SearchText=') },
  { id: 'ebay_uk', name: 'eBay UK', currency: 'GBP', search: at('https://www.ebay.co.uk/sch/i.html?_nkw=') },
  { id: 'ebay_us', name: 'eBay USA', currency: 'USD', search: at('https://www.ebay.com/sch/i.html?_nkw=') },
  { id: 'amazon', name: 'Amazon', currency: 'USD', search: at('https://www.amazon.com/s?k=') },
]
export const PRICE_CURRENCIES: readonly string[] = ['USD', 'GBP', 'EUR', 'CNY']

/** One line of a request changed, only while it is still the line it was. */
export const onLine = (request: RequestRecord, index: number, was: RequestLine, change: (line: RequestLine) => RequestLine): RequestLine[] =>
  request.lineItems.map((line, position) => (position === index && line.description === was.description ? change(line) : line))

/** The same price on the draft that was made from the request already, or null where that line is not on it. */
export function pricedOn(lines: readonly LineItem[], requestId: string, index: number, minor: number): LineItem[] | null {
  const id = quotedLineId(requestId, index)
  return lines.some((line) => line.id === id) ? lines.map((line) => (line.id === id ? { ...line, unitPriceMinor: minor } : line)) : null
}
