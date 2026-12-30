/**
 * AN INVOICE FOR A PURCHASE ORDER comes to what the order comes to (owner,
 * 30 Dec 2026). The assistant says what is on it; the VAT, the tax withheld,
 * the discount, the carriage, the number and the address are put on here, off
 * the order itself and not off anything the model wrote.
 */
import { addressedTo } from '../../domain/documents/addressed'
import { orderAddressOf } from '../../features/requests/orderBill'
import { looksLikeOrder, isOrder, orderNumberIn, orderNumberOn, together } from '../../domain/requests/order'
import { buyerOn } from '../../domain/requests/orderAddress'
import { type OrderRead, firstOf, readOrder } from '../../domain/requests/orderLayout'
import { extraLines, orderWords, pricedOn, statedTotal, termsOn } from '../../domain/requests/orderMoney'
import type { RequestRecord } from '../../domain/requests/types'
import { type CardLine, type DocumentCard, addressOf, priceOf } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { money } from '../../domain/money/money'
import { lettered } from '../../pdf/letterhead/sikky'
import type { Bench, Looking } from './bench'

export interface Billed extends OrderRead {
  readonly number: string
  /** Absent for a file that is not kept yet. */
  readonly order?: RequestRecord
}
interface Asked {
  readonly request_id?: string | undefined
  readonly buyer_reference?: string | undefined
  readonly fileIds: readonly string[]
  readonly name?: string | undefined
  readonly items: readonly string[]
}

const key = (text: string): string => text.toLowerCase().replace(/^\s*(?:l?po|purchase order)\b/, '').replace(/[^\p{L}\p{N}]/gu, '')
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []
/** A tax the model wrote as if it were goods. */
const IS_TAX = /^\W*(?:vat|value added tax|wht|with-?\s?holding(?: tax)?)\b/i

export function billingAt(bench: Bench, { ordersRead }: Looking) {
  const kept = (order: RequestRecord): Billed => ({ order, ...readOrder(order), number: orderNumberOn(order) })

  /** The order it is for: the one named, the one whose number is on it, or the one just opened when it is plainly that. */
  const orderFor = ({ request_id, buyer_reference, fileIds, name, items }: Asked): Billed | undefined => {
    const orders = together(bench.now()).filter(isOrder)
    const named = orders.find(({ id }) => id === request_id)
    if (named !== undefined) return kept(named)
    const number = key(buyer_reference ?? '')
    const numbered = number.length < 3 ? undefined : orders.find((order) => key(orderNumberOn(order)) === number)
    if (numbered !== undefined) return kept(numbered)
    const file = fileIds.map((id) => bench.files.get(id)?.text ?? '').find(looksLikeOrder)
    if (file !== undefined) return { words: file, number: orderNumberIn(file) ?? '' }
    const last = orders.find(({ id }) => id === ordersRead.at(-1))
    if (last === undefined || request_id !== undefined) return undefined
    const there = new Set(wordsIn(orderWords(last)))
    const isThere = (text: string): boolean => wordsIn(text).length > 0 && wordsIn(text).every((word) => there.has(word))
    return (name === undefined || isThere(name)) && items.length > 0 && items.every(isThere) ? kept(last) : undefined
  }

  /** With everything the order puts on or takes off, where that comes to the order's own total. */
  const asOrdered = (card: DocumentCard, billed: Billed, notes: string[]): DocumentCard => {
    if (card.type !== 'invoice') return card
    const { order } = billed
    const { currency, markupPpm } = card
    const read = firstOf(billed, (words) => pricedOn(words, currency))
    const goods = card.lines.filter(({ description }) => !IS_TAX.test(description)).map((line): CardLine => {
      if (line.baseMinor !== undefined) return line
      const same = read?.lines.filter((each) => each.quantityMilli === line.quantityMilli && (read.lines.length === 1 || (each.itemNumber !== undefined && line.description.includes(each.itemNumber)))) ?? []
      const { offer: _offer, ...rest } = line
      return same[0] === undefined ? line : { ...rest, baseMinor: same[0].unitPriceMinor }
    })
    const total = firstOf(billed, (words) => statedTotal(words, currency)) ?? undefined
    const next: DocumentCard = { ...card, lines: goods, ...(total === undefined ? {} : { orderTotalMinor: total }) }
    // Their own markup makes it another sum than the order's.
    if (markupPpm !== 0 || goods.some(({ baseMinor }) => baseMinor === undefined)) return next
    const comesTo = goods.reduce((sum, line) => sum + Math.round(((priceOf(line, 0) ?? 0) * line.quantityMilli) / 1000), 0)
    const terms = firstOf(billed, (words) => termsOn(words, comesTo, currency))
    if (terms === null) {
      if (total !== undefined) notes.push(`The purchase order comes to ${formatMoney(money(currency, total))}, and the app could not work out how from its words. Read its prices, VAT, withholding tax and other charges again, put right what is missing with change_document, and tell the person both totals.`)
      return next
    }
    const { discountRatePpm, taxRatePpm, whtRatePpm } = terms
    const { discountRatePpm: _said, ...bare } = next
    notes.push(`The purchase order’s own VAT, withholding tax, discount and charges are on it, and it comes to the order’s total. Say so.`)
    return {
      ...bare,
      orderTotalMinor: terms.totalMinor,
      taxRatePpm,
      whtRatePpm,
      ...(discountRatePpm === 0 ? {} : { discountRatePpm }),
      lines: [
        ...goods,
        ...extraLines(terms, (at) => `line_${order?.id ?? 'order'}_${at}`).map((line) => ({ id: line.id, description: line.description, quantityMilli: line.quantityMilli, baseMinor: line.unitPriceMinor ?? 0, kept: line })),
      ],
    }
  }

  /** The address the order gives: kept with somebody who has none, and on this one alone for somebody who has another. */
  const addressed = (card: DocumentCard, billed: Billed): DocumentCard => {
    const { customers, company } = bench.now()
    const to = addressOf(card, customers)
    if (card.type !== 'invoice' || to === null || card.deliveryAddress !== undefined || (card.customerAddress ?? '') !== '') return card
    const found = orderAddressOf(billed, to.name, company?.name)
    if (found === undefined) return card
    if (to.wanted) return { ...card, customerAddress: found }
    const has = card.newCustomer?.address ?? customers.find(({ id }) => id === card.customerId)?.address ?? ''
    if (key(has) === key(found)) return card
    return { ...card, deliveryAddress: company?.letterhead !== undefined && addressedTo(found, to.name).to === undefined ? lettered(card.type, to.name, found) : found }
  }

  /** Who ordered, where the assistant put nobody on it. */
  const buyerOf = (billed: Billed): string | undefined => {
    const { company } = bench.now()
    return [billed.order?.buyerName, buyerOn(billed.columns ?? billed.words, company?.name)].find((name) => (name ?? '').trim() !== '')
  }

  return { orderFor, asOrdered, addressed, buyerOf }
}
