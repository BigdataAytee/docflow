/**
 * THE SAME DOCUMENT, MADE TWICE (owner, 30 Dec 2026): one kind, one customer,
 * one day, and the very same lines and prices. It is only ever asked about: the
 * same goods can be sold twice in a day, and only the owner knows.
 *
 * Not a receipt, which is its payment, nor one made from another, a copy that
 * corrects one, or one that repeats: those are meant.
 */
import type { DocumentType } from './types'

interface Line {
  readonly description: string
  readonly quantityMilli: number
  readonly unitPriceMinor?: number | undefined
}
export interface Alike {
  readonly id?: string
  readonly type: DocumentType
  readonly status?: string
  readonly customerId?: string | undefined
  readonly issueDate?: string | null | undefined
  readonly currency: string
  readonly lineItems: readonly Line[]
  readonly discountRatePpm?: number | undefined
  readonly supersedesId?: string | undefined
  readonly convertedFromId?: string | undefined
  readonly recurrenceKey?: string | undefined
  readonly billsBalanceOfId?: string | undefined
}

const lines = ({ lineItems }: Alike): string =>
  JSON.stringify(lineItems.filter(({ description }) => description.trim() !== '').map((line) => [line.description.toLowerCase().replace(/\s+/g, ' ').trim(), line.quantityMilli, line.unitPriceMinor ?? null]))
const isMeant = (one: Alike): boolean => one.type === 'receipt' || [one.supersedesId, one.convertedFromId, one.recurrenceKey, one.billsBalanceOfId].some((each) => each !== undefined)

export function sameDocument<D extends Alike>(made: Alike, documents: readonly D[]): D | undefined {
  if (isMeant(made) || made.customerId === undefined) return undefined
  const mine = lines(made)
  if (mine === '[]') return undefined
  return documents.find(
    (each) =>
      each.id !== made.id && each.type === made.type && each.status !== 'void' && each.customerId === made.customerId && each.issueDate === made.issueDate &&
      each.currency === made.currency && (each.discountRatePpm ?? 0) === (made.discountRatePpm ?? 0) && !isMeant(each) && lines(each) === mine,
  )
}
