/**
 * What has been delivered against what was ordered.
 *
 * Deliveries are a ledger, exactly like payments. Money owed is the invoice's
 * total less its payments; goods owed is what was ordered less what the
 * waybills say went out. So what is outstanding is worked out here every time
 * and stored nowhere: cancel a waybill, or delete one, and its quantities are
 * owed again without anything having to be put back.
 *
 * An order is an invoice that has been issued. A quotation is one too once
 * goods have gone out against it and nobody has billed them yet; when the
 * invoice comes, the same deliveries count against that instead.
 */
import type { DocumentType, LineItem } from '../documents/types'

export interface GoodsDocument {
  readonly id: string
  readonly type: DocumentType
  readonly status: string
  readonly lineItems: readonly LineItem[]
  readonly convertedFromId?: string
  /** An invoice for the rest of the money. Its goods are the first one's. */
  readonly billsBalanceOfId?: string
  readonly supersedesId?: string
  readonly signedAt?: string
  /** Said by a person: work, or goods handed over the counter. */
  readonly nothingToDeliver?: boolean
}

export interface GoodsLine {
  readonly id: string
  readonly description: string
  readonly orderedMilli: number
  readonly deliveredMilli: number
  readonly outstandingMilli: number
}

export type DeliveryState = 'not_delivered' | 'partly_delivered' | 'delivered'

export interface Goods<T extends GoodsDocument = GoodsDocument> {
  readonly order: T
  readonly lines: readonly GoodsLine[]
  readonly orderedMilli: number
  readonly deliveredMilli: number
  readonly outstandingMilli: number
  readonly state: DeliveryState
  /** Every waybill that went out against it, in the order they are held. */
  readonly deliveries: readonly T[]
}

const live = (document: GoodsDocument): boolean => document.status !== 'draft' && document.status !== 'void'

/** Goods that really went out. A draft has not left, a cancelled one never did. */
export const isDelivery = (document: GoodsDocument): boolean => document.type === 'waybill' && live(document)

/** Signed for. One that is not is still a delivery, and says so. */
export const isConfirmed = (waybill: GoodsDocument): boolean =>
  isDelivery(waybill) && (waybill.status === 'delivered' || waybill.signedAt !== undefined)

interface Book<T extends GoodsDocument> {
  readonly byId: ReadonlyMap<string, T>
  readonly invoiceOf: ReadonlyMap<string, T>
  readonly offerOf: ReadonlyMap<string, T>
  /** The issued invoice that took a cancelled one's place, by the cancelled one. */
  readonly againOf: ReadonlyMap<string, T>
  readonly deliveries: Map<string, T[]>
}

/** The first of a quotation and all its revisions: they are one offer. */
function rootOf<T extends GoodsDocument>(byId: ReadonlyMap<string, T>, document: T): string {
  const seen = new Set([document.id])
  let at = document
  while (at.supersedesId !== undefined && !seen.has(at.supersedesId)) {
    const before = byId.get(at.supersedesId)
    if (before === undefined) break
    seen.add(before.id)
    at = before
  }
  return at.id
}

const isInvoice = (document: GoodsDocument): boolean =>
  document.type === 'invoice' && live(document) && document.billsBalanceOfId === undefined

function orderIn<T extends GoodsDocument>(book: Book<T>, document: T): T | null {
  const from = document.convertedFromId === undefined ? undefined : book.byId.get(document.convertedFromId)
  switch (document.type) {
    case 'invoice': {
      if (document.billsBalanceOfId !== undefined) {
        const first = book.byId.get(document.billsBalanceOfId)
        return first === undefined || first.id === document.id ? null : orderIn(book, first)
      }
      if (isInvoice(document)) return document
      // Cancelled and made again: what went out on the first counts on the second.
      const seen = new Set([document.id])
      for (let at = document; at.status === 'void';) {
        const again = book.againOf.get(at.id)
        if (again === undefined || seen.has(again.id)) break
        if (isInvoice(again)) return again
        seen.add(again.id)
        at = again
      }
      // Cancelled and billed again from the same offer.
      return document.status === 'void' && from?.type === 'quotation' ? orderIn(book, from) : null
    }
    case 'quotation': {
      const root = rootOf(book.byId, document)
      return book.invoiceOf.get(root) ?? book.offerOf.get(root) ?? null
    }
    case 'waybill':
      // Delivered first and billed after: the invoice made from it.
      return from === undefined || from.type === 'waybill' ? (book.invoiceOf.get(document.id) ?? null) : orderIn(book, from)
    case 'receipt':
      return null
  }
}

const books = new WeakMap<readonly GoodsDocument[], Book<GoodsDocument>>()

/** Read once for each list of documents, however many screens ask. */
function bookOf<T extends GoodsDocument>(documents: readonly T[]): Book<T> {
  const held = books.get(documents)
  if (held !== undefined) return held as unknown as Book<T>
  const byId = new Map(documents.map((document) => [document.id, document]))
  const invoiceOf = new Map<string, T>()
  const offerOf = new Map<string, T>()
  const againOf = new Map<string, T>()
  for (const document of documents) {
    if (document.type === 'invoice' && document.status !== 'draft' && document.billsBalanceOfId === undefined && document.supersedesId !== undefined && document.supersedesId !== document.id)
      againOf.set(document.supersedesId, document)
    if (isInvoice(document) && document.convertedFromId !== undefined) {
      // Billed from a delivery that went out on an offer: it bills that offer too.
      for (let from = byId.get(document.convertedFromId), hops = 0; hops < 2; hops += 1) {
        const key = from === undefined ? document.convertedFromId : rootOf(byId, from)
        if (!invoiceOf.has(key)) invoiceOf.set(key, document)
        if (from?.type !== 'waybill' || from.convertedFromId === undefined) break
        from = byId.get(from.convertedFromId)
        if (from?.type !== 'quotation') break
      }
    }
    // The newest revision of an offer is the one that stands.
    if (document.type === 'quotation' && live(document)) {
      const root = rootOf(byId, document)
      const now = offerOf.get(root)
      if (now === undefined || depth(byId, document) > depth(byId, now)) offerOf.set(root, document)
    }
  }
  const book: Book<T> = { byId, invoiceOf, offerOf, againOf, deliveries: new Map() }
  for (const document of documents) {
    if (!isDelivery(document)) continue
    const order = orderIn(book, document)
    if (order === null) continue
    book.deliveries.set(order.id, [...(book.deliveries.get(order.id) ?? []), document])
  }
  books.set(documents, book as unknown as Book<GoodsDocument>)
  return book
}

function depth<T extends GoodsDocument>(byId: ReadonlyMap<string, T>, document: T): number {
  const seen = new Set<string>()
  let at: T | undefined = document
  while (at !== undefined && !seen.has(at.id)) {
    seen.add(at.id)
    at = at.supersedesId === undefined ? undefined : byId.get(at.supersedesId)
  }
  return seen.size
}

const same = (a: string, b: string): boolean => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()

/**
 * The ordered lines this one is of. A line keeps its id from one document to the
 * next; one typed again by hand is known by its words.
 */
function matching(ordered: readonly LineItem[], line: LineItem): number[] {
  const byId = ordered.flatMap((one, index) => (one.id === line.id ? [index] : []))
  return byId.length > 0 ? byId : ordered.flatMap((one, index) => (same(one.description, line.description) ? [index] : []))
}

/**
 * Puts what went out against the lines it was ordered on.
 */
function tally(ordered: readonly LineItem[], gone: readonly LineItem[]): number[] {
  const delivered = ordered.map(() => 0)
  for (const line of gone) {
    const at = matching(ordered, line)
    const last = at[at.length - 1]
    // Not on the order: it is nobody's delivery of anything here.
    if (last === undefined) continue
    let left = line.quantityMilli
    for (const index of at) {
      const room = Math.max(0, (ordered[index] as LineItem).quantityMilli - (delivered[index] as number))
      const here = index === last ? left : Math.min(left, room)
      delivered[index] = (delivered[index] as number) + here
      left -= here
    }
  }
  return delivered
}

/**
 * The number each thing on a waybill has on the document it was made from, so
 * a part delivery says 3, 4 and 12 as the order does. None at all when
 * something on it is not on the order: half a set of numbers is a wrong one.
 */
export function serialsOf(documents: readonly GoodsDocument[], waybill: Pick<GoodsDocument, 'type' | 'convertedFromId'>, lines: readonly LineItem[]): number[] | undefined {
  if (waybill.type !== 'waybill' || waybill.convertedFromId === undefined) return undefined
  const from = documents.find(({ id }) => id === waybill.convertedFromId)
  if (from === undefined) return undefined
  const places = lines.map((line) => matching(from.lineItems, line)[0])
  const found = places.filter((place) => place !== undefined)
  return found.length === lines.length && new Set(found).size === found.length ? found.map((place) => place + 1) : undefined
}

const linesOf = (ordered: readonly LineItem[], gone: readonly LineItem[]): GoodsLine[] => {
  const delivered = tally(ordered, gone)
  return ordered.map((line, index) => {
    const went = delivered[index] as number
    return {
      id: line.id,
      description: line.description,
      orderedMilli: line.quantityMilli,
      deliveredMilli: went,
      outstandingMilli: Math.max(0, line.quantityMilli - went),
    }
  })
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

function goodsIn<T extends GoodsDocument>(book: Book<T>, order: T): Goods<T> {
  const deliveries = book.deliveries.get(order.id) ?? []
  const lines = linesOf(order.lineItems, deliveries.flatMap((waybill) => waybill.lineItems))
  const orderedMilli = sum(lines.map((line) => line.orderedMilli))
  const outstandingMilli = sum(lines.map((line) => line.outstandingMilli))
  return {
    order,
    lines,
    orderedMilli,
    outstandingMilli,
    // Never more than was ordered: what is too much is no further along.
    deliveredMilli: orderedMilli - outstandingMilli,
    state: outstandingMilli === 0 ? 'delivered' : outstandingMilli === orderedMilli ? 'not_delivered' : 'partly_delivered',
    deliveries,
  }
}

/** The order this document belongs to, whichever paper of it this is. */
export const orderOf = <T extends GoodsDocument>(documents: readonly T[], document: T): T | null =>
  orderIn(bookOf(documents), document)

/** What was ordered, what has gone and what is left. Null when nothing was ordered. */
export function goodsOf<T extends GoodsDocument>(documents: readonly T[], document: T): Goods<T> | null {
  const book = bookOf(documents)
  const order = orderIn(book, document)
  if (order === null || !order.lineItems.some((line) => line.quantityMilli > 0)) return null
  return goodsIn(book, order)
}

/** Nothing was ever to go out. A waybill that did go says otherwise, and wins. */
export const hasNothingToGo = (goods: Goods): boolean => goods.order.nothingToDeliver === true && goods.deliveries.length === 0

/** Every order there is, delivered or not. */
export function ordersOf<T extends GoodsDocument>(documents: readonly T[]): Goods<T>[] {
  const book = bookOf(documents)
  return documents
    .filter((document) => isInvoice(document) || (document.type === 'quotation' && book.deliveries.has(document.id)))
    .map((document) => goodsIn(book, document))
    .filter((goods) => goods.orderedMilli > 0 && !hasNothingToGo(goods))
}

/** Every order with goods still owed. The one answer behind every count and list of them. */
export const awaitingDelivery = <T extends GoodsDocument>(documents: readonly T[]): Goods<T>[] =>
  ordersOf(documents).filter((goods) => goods.outstandingMilli > 0)

/** One line of a waybill against its order, before that waybill goes. */
export interface GoingOut {
  readonly orderedMilli: number
  /** Gone on the other waybills. */
  readonly goneMilli: number
  readonly leftMilli: number
  readonly problem: 'too_many' | 'not_ordered' | null
}

/** The other waybills of this one's order, so it is never counted against itself. */
function othersOf<T extends GoodsDocument>(documents: readonly T[], waybill: T): { order: T; gone: LineItem[] } | null {
  const book = bookOf(documents)
  const order = orderIn(book, waybill)
  if (order === null) return null
  const gone = (book.deliveries.get(order.id) ?? []).filter((one) => one.id !== waybill.id).flatMap((one) => [...one.lineItems])
  return { order, gone }
}

/**
 * Each line about to go out, and whether it may: never more than was ordered.
 * Empty when the waybill answers no order, because then nothing limits it.
 */
export function goingOut<T extends GoodsDocument>(
  documents: readonly T[],
  waybill: T,
  lines: readonly LineItem[],
): ReadonlyMap<string, GoingOut> {
  const found = new Map<string, GoingOut>()
  const others = othersOf(documents, waybill)
  if (others === null) return found
  const { order, gone } = others
  const before = tally(order.lineItems, gone)
  // Read together, so two lines of the same thing share what is left of it.
  const after = tally(order.lineItems, [...gone, ...lines])
  for (const line of lines) {
    const at = matching(order.lineItems, line)
    const orderedMilli = sum(at.map((index) => (order.lineItems[index] as LineItem).quantityMilli))
    const goneMilli = sum(at.map((index) => before[index] as number))
    const now = sum(at.map((index) => after[index] as number))
    found.set(line.id, {
      orderedMilli,
      goneMilli,
      leftMilli: Math.max(0, orderedMilli - goneMilli),
      problem: at.length === 0 ? 'not_ordered' : now > orderedMilli ? 'too_many' : null,
    })
  }
  return found
}

/** What `leftAfter` says, as a waybill prints it. */
export const asFollowing = (left: readonly GoodsLine[] | null): { description: string; quantityMilli: number }[] | undefined =>
  left?.map((line) => ({ description: line.description, quantityMilli: line.outstandingMilli }))

/** What will still be owed once this one has gone. Null when it answers no order. */
export function leftAfter<T extends GoodsDocument>(
  documents: readonly T[],
  waybill: T,
  lines: readonly LineItem[],
): GoodsLine[] | null {
  const others = othersOf(documents, waybill)
  return others === null ? null : linesOf(others.order.lineItems, [...others.gone, ...lines]).filter((line) => line.outstandingMilli > 0)
}
