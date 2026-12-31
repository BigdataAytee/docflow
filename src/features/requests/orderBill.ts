/**
 * WHAT AN ORDER PUTS ON ITS INVOICE when nobody has been asked: "Make invoice"
 * on the order itself. The prices and the sums are the order's own where they
 * add up to its total (`orderMoney.ts`); the names are the ones already kept.
 */
import type { LineItem } from '../../domain/documents/types'
import { addressOn } from '../../domain/requests/orderAddress'
import { type OrderRead, firstOf } from '../../domain/requests/orderLayout'
import { lineDescription } from '../../domain/requests/naming'
import { type OrderTerms, type PricedLine, extraLines, pricedOn, termsOn } from '../../domain/requests/orderMoney'

/** Down the columns first: across them, an address runs into whatever is beside it. */
export const orderAddressOf = ({ words, columns }: OrderRead, buyer: string | undefined, ours: string | undefined): string | undefined =>
  (columns === undefined ? undefined : addressOn(columns, buyer, ours)) ?? addressOn(words, buyer, ours)

export interface OrderBill {
  readonly lineItems: readonly LineItem[]
  readonly rates: { readonly discountRatePpm?: number; readonly taxRatePpm?: number; readonly whtRatePpm?: number }
}

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []
/** The line already kept that one of the order's is. */
const named = (line: PricedLine, kept: readonly LineItem[], taken: Set<string>): LineItem | undefined => {
  const own = new Set(words(`${line.itemNumber ?? ''} ${line.description}`))
  const score = (each: LineItem): number => words(each.description).filter((word) => own.has(word)).length
  const [best] = kept.filter((each) => !taken.has(each.id) && each.quantityMilli === line.quantityMilli && score(each) > 0).sort((a, b) => score(b) - score(a))
  if (best !== undefined) taken.add(best.id)
  return best
}

const ratesOf = ({ discountRatePpm, taxRatePpm, whtRatePpm }: OrderTerms): OrderBill['rates'] => ({ taxRatePpm, whtRatePpm, ...(discountRatePpm === 0 ? {} : { discountRatePpm }) })

export function orderBill(order: OrderRead, currency: string, orderId: string, kept: readonly LineItem[]): OrderBill {
  const withExtras = (lines: readonly LineItem[], terms: OrderTerms): OrderBill => ({
    lineItems: [...lines.map((line) => ({ ...line, taxable: true })), ...extraLines(terms, (at) => `${orderId}-extra-${at}`)],
    rates: ratesOf(terms),
  })
  const isPriced = kept.length > 0 && kept.every(({ unitPriceMinor }) => unitPriceMinor !== undefined)
  const comesTo = kept.reduce((sum, { unitPriceMinor = 0, quantityMilli }) => sum + Math.round((unitPriceMinor * quantityMilli) / 1000), 0)
  const quoted = isPriced ? firstOf(order, (text) => termsOn(text, comesTo, currency)) : null
  if (quoted !== null) return withExtras(kept, quoted)

  const read = firstOf(order, (text) => pricedOn(text, currency))
  if (read !== null) {
    const taken = new Set<string>()
    return withExtras(
      read.lines.map((line, at) => {
        const { quantityMilli, unitPriceMinor, unit } = line
        const held = named(line, kept, taken)
        return { id: `${orderId}-line-${at}`, taxable: true, ...(unit === undefined ? {} : { unit }), ...held, description: held?.description ?? lineDescription(line), quantityMilli, unitPriceMinor }
      }),
      read.terms,
    )
  }
  return { lineItems: kept, rates: {} }
}
