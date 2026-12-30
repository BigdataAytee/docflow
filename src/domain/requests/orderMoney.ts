/**
 * WHAT A PURCHASE ORDER COMES TO, as it says itself (owner, 30 Dec 2026): the
 * prices, and what is put on or taken off them, for the invoice that answers it.
 *
 * Nothing is taken on trust. The figures printed on it are tried in the same
 * sum an invoice is worked out with, and used only where that comes to a total
 * the order prints, to the last kobo, and leaves no other total on it
 * unexplained. Otherwise there is no answer, only the total it states.
 */
import { minorUnitsFor } from '../locale/bank-fields'
import { computeTotals } from '../money/totals'
import type { LineItem } from '../documents/types'
import type { RequestLine, RequestRecord } from './types'

/** Something charged beside the goods: the carriage, the fitting. */
export interface Extra {
  readonly label: string
  readonly minor: number
  readonly taxable: boolean
}
export interface OrderTerms {
  readonly discountRatePpm: number
  readonly taxRatePpm: number
  readonly whtRatePpm: number
  readonly extras: readonly Extra[]
  readonly totalMinor: number
}
export interface PricedLine extends RequestLine {
  readonly unitPriceMinor: number
}

/** Everything written on it, and what was read off its picture. */
export const orderWords = ({ pages }: Pick<RequestRecord, 'pages'>): string =>
  pages.flatMap(({ typed, text, money }) => [typed ?? '', text, money ?? '']).filter((each) => each !== '').join('\n')

const KINDS = {
  wht: /with-?\s?hold|\bw\.?\s?h\.?\s?t\b/i,
  tax: /\bv\.?\s?a\.?\s?t\b|value[\s-]added|\bgst\b|\btva\b|\bsales tax\b|^\W*tax\b/i,
  discount: /\bdiscount\b|\brebate\b/i,
}
type Kind = keyof typeof KINDS
const EXTRA = /\b(?:deliver(?:y|ies)|transport(?:ation)?|freight|haulage|logistics|handling|installation|shipping|carriage|packing|packaging|insurance|service charge|misc(?:ellaneous)?\.?(?: charges?)?|(?:other|additional|extra) charges?)\b/i
/** The number a tax office gave somebody, and no tax on anything. */
const A_NUMBER = /\b(?:reg(?:istration)?|tin|no|number|id)\b\.?\s*[:#]?\s*[\w-]*\d{5}/i
const TOTAL = /\btotal\b|\bnet (?:payable|amount|pay)\b|\bamount (?:payable|due)\b|\b(?:order|po) value\b/i
const BEFORE = /\bsub-?\s?total\b|\bbefore\b|\bexcl/i

/** Taken off is printed with a minus as often as not. A dash inside a number is a part's or a day's. */
const FIGURE = /(?<![\w.,/]|[\w.,/][-−–])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,3})?)(?![\w/]|[.,]\d|-\w|\s?%)/g
const PERCENT = /(\d{1,2}(?:\.\d{1,3})?)\s?%/g

interface Seen {
  readonly at: number
  readonly length: number
  readonly value: number
  /** Written as money is: with its pence, or its commas. */
  readonly isMoney: boolean
}
/** NGN3,000,000 and ₦3,000,000 are figures with a word stuck to them. */
const loosened = (row: string): string => row.replace(/\b(?:NGN|N|GHS|KES|ZAR|USD|GBP|EUR)(?=[-−–]?\d{1,3}(?:,\d{3}|\.\d{2}\b))/g, (word) => ' '.repeat(word.length))
const figuresIn = (row: string): Seen[] =>
  [...loosened(row).matchAll(FIGURE)].map((found) => ({ at: found.index, length: found[0].length, value: Number(found[0].replaceAll(',', '')), isMoney: /,|\.\d{2}$/.test(found[0]) }))
const rowsOf = (words: string): string[] => words.split('\n').map((row) => row.trim()).filter((row) => row !== '')

/** Priced in somebody else's money, it says nothing about ours. */
const isOurs = (words: string, currency: string): boolean => {
  const named: readonly string[] = words.match(/\b(?:USD|EUR|GBP|NGN|GHS|KES|ZAR|XOF|XAF|CNY|AED|INR)\b/g) ?? []
  return named.length === 0 || named.includes(currency)
}

const LINE = { quantityMilli: 1000, description: '' }
const sumOf = (goods: number, extras: readonly Extra[], currency: string, rates: Record<Kind, number>) =>
  computeTotals({
    type: 'invoice',
    currency,
    lines: [{ ...LINE, id: 'goods', unitPriceMinor: goods, taxable: true }, ...extras.map(({ minor, taxable }, at) => ({ ...LINE, id: `${at}`, unitPriceMinor: minor, taxable }))],
    discountRate: rates.discount,
    taxRate: rates.tax,
    whtRate: rates.wht,
  })

/** The last total it states, whether or not anybody can say how it was come to. */
export function statedTotal(words: string, currency: string): number | undefined {
  if (!isOurs(words, currency)) return undefined
  const rows = rowsOf(words)
  const scale = minorUnitsFor(currency)
  // The one called grand is the one, wherever on the page it was drawn.
  return totalsIn(rows.filter((row) => /\bgrand\s+total\b/i.test(row)), scale).at(-1) ?? totalsIn(rows, scale).at(-1)
}
function totalsIn(rows: readonly string[], scale: number): number[] {
  return rows.flatMap((row, at) => {
    if (!TOTAL.test(row) || BEFORE.test(row) || KINDS.wht.test(row) || (KINDS.tax.test(row) && !/\bincl|\bgrand|\bplus\b/i.test(row))) return []
    const here = figuresIn(row).filter(({ isMoney }) => isMoney)
    // The word on one row and its figure alone on the next. A column of figures says which is whose to nobody.
    const next = rows[at + 1] ?? ''
    const isWord = (text: string): boolean => /\p{L}{4}/u.test(text)
    const isColumn = !isWord(rows[at + 2] ?? '') && figuresIn(rows[at + 2] ?? '').length > 0
    const found = here.length > 0 ? here : isWord(next) || isColumn ? [] : figuresIn(next).filter(({ isMoney }) => isMoney)
    return found.slice(-1).map(({ value }) => Math.round(value * scale))
  })
}

/** What is put on goods that come to this much. Null where the order's own total does not bear it out. */
export function termsOn(words: string, goodsMinor: number, currency: string): OrderTerms | null {
  if (goodsMinor <= 0 || !isOurs(words, currency)) return null
  const scale = minorUnitsFor(currency)
  const rows = rowsOf(words)
  const minor = (value: number): number => Math.round(value * scale)
  const printed = new Set(rows.flatMap((row) => figuresIn(row).filter(({ isMoney }) => isMoney).map(({ value }) => minor(value))))
  const totals = [...new Set(totalsIn(rows, scale))]

  const said = (kind: Kind): readonly string[] => rows.filter((row) => KINDS[kind].test(row) && !A_NUMBER.test(row) && (kind !== 'tax' || !KINDS.wht.test(row) || /\bvat\b/i.test(row)))
  const isOf = (rate: number): boolean => rate > 0 && rate < 400_000
  /** Every rate it could be: as it is printed, or as its amount makes it. */
  const ratesOf = (kind: Kind, ...bases: readonly number[]): number[] => {
    const about = said(kind)
    if (about.length === 0) return [0]
    const percents = about.flatMap((row) => [...row.matchAll(PERCENT)].map((found) => Math.round(Number(found[1]) * 10_000)))
    const amounts = about.flatMap((row) => figuresIn(row).filter(({ isMoney }) => isMoney).flatMap(({ value }) => bases.map((base) => Math.round((minor(value) / base) * 1_000_000))))
    // A table read in columns has its figures somewhere else: only a rate somebody would charge.
    const loose = percents.length + amounts.length > 0 ? [] : [...printed].flatMap((each) => bases.map((base) => (each / base) * 1_000_000)).filter((rate) => Number.isInteger(rate) && rate % 5_000 === 0)
    return [...new Set([...percents, ...amounts, ...loose].filter(isOf)), 0]
  }

  const charged = rows.flatMap((row): Omit<Extra, 'taxable'>[] => {
    const figures = figuresIn(row).filter(({ isMoney }) => isMoney)
    const [first] = figures
    if (!EXTRA.test(row) || TOTAL.test(row) || KINDS.tax.test(row) || first === undefined || row.length > 80) return []
    const label = row.slice(0, first.at).replace(/^\s*\d{1,2}[.)]?\s+/, '').replace(/[\s:.\-–|₦$£€]+$/, '').replace(/\s+(?:NGN|N|\d+)$/, '').trim()
    return EXTRA.test(label) && figures.at(-1)?.value !== 0 ? [{ label, minor: minor((figures.at(-1) ?? first).value) }] : []
  })
  const extrasTried: (readonly Extra[])[] = [[], ...(charged.length === 0 ? [] : [true, false].map((taxable) => charged.map((each) => ({ ...each, taxable }))))]

  const found: { readonly terms: OrderTerms; readonly used: number }[] = []
  for (const extras of extrasTried) {
    const whole = goodsMinor + extras.reduce((sum, each) => sum + each.minor, 0)
    for (const discount of ratesOf('discount', whole)) {
      const net = sumOf(goodsMinor, extras, currency, { discount, tax: 0, wht: 0 }).net.minor
      // Taxed on all of it, or on the goods and not on what carried them.
      const goodsNet = sumOf(goodsMinor, [], currency, { discount, tax: 0, wht: 0 }).net.minor
      for (const tax of ratesOf('tax', net, goodsNet))
        for (const wht of ratesOf('wht', net)) {
          const sum = sumOf(goodsMinor, extras, currency, { discount, tax, wht })
          const explained = [goodsMinor, whole, net, net + sum.tax.minor, net - sum.wht.minor, sum.payable.minor]
          const used = [discount, tax, wht].filter((rate) => rate > 0).length + (extras.length > 0 ? 1 : 0)
          const isBorneOut = totals.length > 0 ? totals.includes(sum.payable.minor) && totals.every((each) => explained.includes(each)) : used > 0 && printed.has(sum.payable.minor) && ![goodsMinor, whole, net].includes(sum.payable.minor)
          if (isBorneOut) found.push({ used, terms: { discountRatePpm: discount, taxRatePpm: tax, whtRatePpm: wht, extras, totalMinor: sum.payable.minor } })
        }
    }
  }
  const most = Math.max(...found.map(({ used }) => used))
  const all = found.filter(({ used }) => used === most).map(({ terms }) => terms)
  // 7.5% of the goods and carriage, before 8.25% of the goods alone: one is a rate somebody charges.
  const isARate = (rate: number): boolean => rate % 5_000 === 0
  const plain = all.filter(({ discountRatePpm, taxRatePpm, whtRatePpm }) => [discountRatePpm, taxRatePpm, whtRatePpm].every(isARate))
  const best = plain.length > 0 ? plain : all
  const [one] = best
  if (one === undefined) return null
  // Two ways to the same total are two different invoices.
  return best.every((each) => each.taxRatePpm === one.taxRatePpm && each.whtRatePpm === one.whtRatePpm && each.discountRatePpm === one.discountRatePpm && each.extras.length === one.extras.length) ? one : null
}

const UNIT = /^\s*(pcs?|pieces?|nos?|each|ea|units?|sets?|bags?|cartons?|box(?:es)?|rolls?|drums?|pairs?|bundles?|lengths?|m|kg|tons?|lit(?:re|er)s?|l)\b\.?/i
/** `77A10-20301`, `P144347`. */
const PART = /(?<![\w-])(?=[A-Z\d/-]*\d)(?=[A-Z\d/-]*[A-Z-])[A-Z\d][A-Z\d/-]{4,}(?![\w-])/

/** The rows whose own sum is right: so many, at so much each, come to so much. */
function pricedRows(words: string, scale: number): PricedLine[] {
  const rows = rowsOf(words)
  return rows.flatMap((row, index): PricedLine[] => {
    if (TOTAL.test(row) || BEFORE.test(row) || (['wht', 'tax', 'discount'] as const).some((kind) => KINDS[kind].test(row))) return []
    const figures = figuresIn(row)
    const [each, all] = figures.filter(({ isMoney }) => isMoney).slice(-2)
    if (each === undefined || all === undefined) return []
    const many = [...figures].reverse().find((figure) => figure !== each && figure !== all && figure.value > 0 && Math.round(figure.value * each.value * scale) === Math.round(all.value * scale))
    if (many === undefined) return []
    const after = row.slice(many.at + many.length)
    const unit = UNIT.exec(after)
    const cut = [each, all, { at: many.at, length: many.length + (unit?.[0].length ?? 0) }].sort((a, b) => b.at - a.at)
    const rest = cut.reduce((text, { at, length }) => `${text.slice(0, at)} ${text.slice(at + length)}`, loosened(row).padEnd(row.length))
    const part = PART.exec(rest)?.[0]
    const tidy = (text: string): string => text.replace(/^\s*\d{1,3}[.)]?\s+/, '').replace(/[₦$£€|]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:.,–-]+|[\s:.,–-]+$/g, '')
    const own = tidy(part === undefined ? rest : rest.replace(part, ' '))
    const description = /\p{L}{3}/u.test(own) ? own : (part ?? tidy(rows[index - 1] ?? ''))
    if (description === '') return []
    return [{
      description,
      quantityMilli: Math.round(many.value * 1000),
      unitPriceMinor: Math.round(each.value * scale),
      ...(part === undefined || part === description ? {} : { itemNumber: part }),
      ...(unit?.[1] === undefined ? {} : { unit: unit[1].toLowerCase() }),
    }]
  })
}

/** Its own lines with their prices, and what is put on them, where all of it adds up. */
export function pricedOn(words: string, currency: string): { readonly lines: readonly PricedLine[]; readonly terms: OrderTerms } | null {
  // The same page read twice, by its words and by its picture, is one page.
  const seen = new Map<string, PricedLine>()
  const all = pricedRows(words, minorUnitsFor(currency)).filter((line) => !EXTRA.test(line.description))
  for (const line of all) {
    const key = `${line.itemNumber ?? line.description.toLowerCase()} ${line.quantityMilli} ${line.unitPriceMinor}`
    if (!seen.has(key)) seen.set(key, line)
  }
  for (const lines of [all, [...seen.values()]]) {
    const terms = termsOn(words, lines.reduce((sum, line) => sum + Math.round((line.unitPriceMinor * line.quantityMilli) / 1000), 0), currency)
    if (terms !== null) return { lines, terms }
  }
  return null
}

/** What an invoice has beside the goods, as lines of its own. */
export const extraLines = ({ extras }: OrderTerms, idOf: (at: number) => string): LineItem[] =>
  extras.map(({ label, minor, taxable }, at) => ({ id: idOf(at), description: label, quantityMilli: 1000, unitPriceMinor: minor, taxable }))
