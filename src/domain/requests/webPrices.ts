/**
 * A PRICE OFF A PAGE THAT SOMEBODY ELSE PUBLISHED (owner, 29 Dec 2026).
 *
 * Read by rule and never by the model, and only where it stands beside the part
 * asked for: a shop's page is full of other people's prices. The mark is read
 * whole, because `R$582` is Brazil's money and not America's. Where any of that
 * is not certain there is no price, and the page is offered to be looked at.
 */
import { minorUnitsFor } from '../locale/bank-fields'
import { parseAmount } from '../money/parse'
import { inHome, webLink } from './prices'

export interface WebPage {
  readonly url: string
  readonly title: string
  readonly content: string
}
export interface PublishedPrice {
  readonly minor: number
  readonly currency: string
  /** The lowest of several: it depends on how many, or which. */
  readonly from?: true
}
export interface WebPrice {
  readonly link: string
  readonly shop: string
  readonly title: string
  /** Absent where the page does not say, or not surely. */
  readonly price?: PublishedPrice
  /** That, in the business's own money today. */
  readonly homeMinor?: number
}
/** What one part came to. */
export interface PartPrices {
  readonly part: string
  readonly rows: readonly WebPrice[]
  readonly problem?: 'limit' | 'unreachable'
}

const MARKS: Readonly<Record<string, string>> = {
  'US$': 'USD', 'USD$': 'USD', 'R$': 'BRL', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', 'SG$': 'SGD',
  '£': 'GBP', '€': 'EUR', '₦': 'NGN', '₹': 'INR',
}
const CODES = ['USD', 'NGN', 'GBP', 'EUR', 'CNY', 'RMB', 'INR', 'ZAR', 'AED', 'CAD', 'AUD', 'BRL', 'KES', 'GHS', 'TRY', 'PLN', 'JPY', 'KZT', 'SGD', 'HKD', 'NZD', 'SAR', 'RUB', 'UAH', 'MXN', 'CHF', 'SEK', 'DKK', 'NOK']
/** Whose dollar a bare one is. */
const DOLLARS: readonly (readonly [RegExp, string])[] = [[/\.ca$/, 'CAD'], [/\.au$/, 'AUD'], [/\.nz$/, 'NZD'], [/\.sg$/, 'SGD'], [/\.hk$/, 'HKD'], [/\.mx$/, 'MXN']]

const FIGURE = String.raw`\d{1,3}(?:[.,\u00a0 ]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)`
const AMOUNT = new RegExp(String.raw`(?:(?<![A-Za-z])(${CODES.join('|')})\s?\$?\s?|([A-Za-z]{0,3}\$|[£€₦₹])\s?|(?<![\d.,$£€₦₹A-Za-z-]))(${FIGURE})(\s?[-–]\s?(?:[A-Z]{0,3}[$£€₦₹])?\s?\d)?(?:[\d.,]*\s?(${CODES.join('|')}|€)(?![A-Za-z]))?`, 'g')
/** What it costs to send it, what it used to be, what is saved: none of them is the price. */
const NOT_THE_PRICE = /(?:shipping|delivery|postage|orders?|over|save|saved|off|deposit|was|msrp|core|from other sellers)[\s:]*$/i

/** Which mark is the decimal one: two figures after the last of them, and never three. */
function minorOf(figure: string, currency: string): number | null {
  const bare = figure.replace(/[\u00a0 ]/g, '')
  const last = Math.max(bare.lastIndexOf('.'), bare.lastIndexOf(','))
  const decimal = last >= 0 && bare.length - last - 1 < 3 ? (bare[last] as '.' | ',') : bare[last] === '.' ? ',' : '.'
  const minor = parseAmount(bare, { scale: minorUnitsFor(currency), decimal })
  return minor !== null && minor > 0 ? minor : null
}

interface Amount extends PublishedPrice {
  readonly at: number
}
export function amountsIn(text: string, host: string): readonly Amount[] {
  return [...text.matchAll(AMOUNT)].flatMap((found): Amount[] => {
    const [, code, mark, figure = '', range, after] = found
    const said = code ?? (after === '€' ? 'EUR' : after) ?? (mark === '$' ? (DOLLARS.find(([tail]) => tail.test(host))?.[1] ?? 'USD') : mark === undefined ? undefined : MARKS[mark.toUpperCase()])
    if (said === undefined || NOT_THE_PRICE.test(text.slice(Math.max(0, found.index - 24), found.index))) return []
    const currency = said === 'RMB' ? 'CNY' : said
    const minor = minorOf(figure, currency)
    return minor === null ? [] : [{ minor, currency, at: found.index, ...(range === undefined ? {} : { from: true as const }) }]
  })
}

/** `77A10-20301`, `77A1020301` and `77a10 20301` are one part. `77A10-203011` is another. */
const partPattern = (part: string): RegExp | null => {
  const letters = part.match(/[a-z\d]/gi) ?? []
  return letters.length < 4 ? null : new RegExp(`(?<![a-z\\d])${letters.join('[\\s./-]*')}(?![a-z\\d])`, 'gi')
}
/** On a page about it, and in a list of many things. */
const NEAR = 700
const NEAR_IN_A_LIST = 220
const ANOTHER = /[a-z\d]*\d[a-z\d]*[-/][a-z\d]*\d[a-z\d]*/gi

/** The price beside the part, or undefined. Null when the page is not about it at all. */
export function priceOn(page: WebPage, part: string): PublishedPrice | undefined | null {
  const pattern = partPattern(part)
  if (pattern === null) return null
  const text = `${page.title}\n${page.content}`
  const seen = [...text.matchAll(pattern)]
  if (seen.length === 0) return null
  const isIts = seen.some(({ index }) => index < page.title.length)
  const amounts = amountsIn(text, hostOf(page.url))
  const same = (each: string): boolean => new RegExp(pattern.source, 'i').test(each)
  for (const { index, 0: said } of seen) {
    const end = index + said.length
    const next = amounts.find(({ at }) => at >= end)
    if (next === undefined || next.at - end > (isIts ? NEAR : NEAR_IN_A_LIST)) continue
    // Down a list, the next thing's price is not this one's.
    if (!isIts && (text.slice(end, next.at).match(ANOTHER) ?? []).some((each) => !same(each))) continue
    const { at: _where, ...price } = next
    return price
  }
  return undefined
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const MOST_ROWS = 6
/** Cheapest first, then those that name no price. A page that does not have the number on it is left out. */
export function pricesOn(pages: readonly WebPage[], part: string, home: string, rateOf: (currency: string) => number | null): readonly WebPrice[] {
  const rows = pages.flatMap((page): WebPrice[] => {
    const link = webLink(page.url)
    const price = priceOn(page, part)
    if (link === undefined || price === null) return []
    const rate = price === undefined ? null : price.currency === home ? 1 : rateOf(price.currency)
    return [{
      link,
      shop: hostOf(page.url),
      title: page.title.replace(/\s+/g, ' ').trim().slice(0, 90),
      ...(price === undefined ? {} : { price }),
      ...(price === undefined || rate === null ? {} : { homeMinor: inHome(price.minor, price.currency, home, rate) }),
    }]
  })
  const once = rows.filter((row, at) => rows.findIndex(({ shop, price }) => shop === row.shop && JSON.stringify(price) === JSON.stringify(row.price)) === at)
  const rank = ({ homeMinor, price }: WebPrice): number => homeMinor ?? (price === undefined ? Infinity : Number.MAX_SAFE_INTEGER)
  return once.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b))).slice(0, MOST_ROWS)
}
