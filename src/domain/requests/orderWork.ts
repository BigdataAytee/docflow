/**
 * WHAT IS STILL TO BE DONE FOR A PURCHASE ORDER (owner, 29 Dec 2026): its
 * invoice, and the waybill for its goods.
 *
 * Worked out from the papers each time and kept nowhere, so it is right when
 * one is made anywhere in the app, and asked for again when one is cancelled.
 * A paper is an order's when it was made from it, has the order's own number
 * on it, or came of the request or the quotation the order answers. One that is
 * one order's is never counted for another.
 */
import { type GoodsDocument, goodsOf, hasNothingToGo, isDelivery } from '../deliveries/ledger'
import { type ChainDocument, type ChainRequest, chainsIn } from '../documents/chain'
import { particularsOf } from '../documents/particulars'
import { isFinished, orderNumberOn } from './order'
import { type OrderLinks, quotedOn } from './orderMatch'
import { liveQuotationFor } from './status'
import type { RequestRecord } from './types'

export interface WorkDocument extends GoodsDocument, ChainDocument {
  readonly id: string
  readonly issuedReference?: string | null
  readonly terms?: string | undefined
  readonly customerId?: string
}

/** `part`: some of the goods have gone, and some have not. */
export type Step = 'todo' | 'started' | 'part' | 'done'
export interface Work<D> {
  readonly order: RequestRecord
  readonly of?: RequestRecord
  /** The offer it says yes to, as it stands now. */
  readonly quotation?: D
  readonly invoice: { readonly step: Step; readonly document?: D }
  /** `from` is what a waybill can be made of now: nothing before there is an invoice or an issued quotation. */
  readonly waybill: { readonly step: Step; readonly document?: D; readonly from?: D }
  /** Somebody said it is all done. */
  readonly finished: boolean
  /** The order this one is another copy of, or itself: a PDF and a photograph of one order are one order. */
  readonly one?: string
}

const bare = (number: string): string => number.toLowerCase().replace(/^\s*(?:l\.?\s?p\.?\s?o\.?|p\.?\s?o\.?|purchase order)(?![a-z])\s*(?:(?:no|number)\b\.?)?/, '').replace(/[^\p{L}\p{N}]/gu, '')
const live = ({ status }: { readonly status: string }): boolean => status !== 'void'

/** Each order, with what it is known to belong with. */
export function joined<D extends WorkDocument>(orders: readonly RequestRecord[], documents: readonly D[], { matches }: OrderLinks): readonly (RequestRecord & ChainRequest)[] {
  if (orders.length === 0) return []
  const quotations = documents.filter(({ type }) => type === 'quotation')
  const byNumber = new Map<string, D[]>()
  for (const document of documents) {
    if (!live(document) || (document.type !== 'invoice' && document.type !== 'waybill')) continue
    const number = bare(particularsOf(document.terms).order ?? '')
    if (number.length > 2 && /\d/.test(number)) byNumber.set(number, [...(byNumber.get(number) ?? []), document])
  }
  return orders.map((order) => {
    const match = matches.get(order.id)
    const quoted = match === undefined || match.of !== undefined || match.said ? undefined : quotedOn(order, quotations)
    const numbered = (byNumber.get(bare(orderNumberOn(order))) ?? []).filter(({ customerId }) => customerId === undefined || order.customerId === undefined || customerId === order.customerId)
    return { ...order, also: [match?.of, quoted?.id, ...numbered.map(({ id }) => id)].filter((id) => id !== undefined) }
  })
}

export function orderWork<D extends WorkDocument>(orders: readonly RequestRecord[], requests: readonly RequestRecord[], documents: readonly D[], links: OrderLinks): ReadonlyMap<string, Work<D>> {
  const work = new Map<string, Work<D>>()
  if (orders.length === 0) return work
  const linked = joined(orders, documents, links)
  const byId = new Map(documents.map((document) => [document.id, document]))
  const requestOf = new Map(requests.map((request) => [request.id, request]))
  const chain = chainsIn({ documents, requests: [...requests, ...linked], payments: [] })

  /** Whose each paper is, where that is plain from the paper. */
  const owner = new Map<string, string>()
  for (const order of linked) if (order.quotationId !== undefined && byId.has(order.quotationId)) owner.set(order.quotationId, order.id)
  for (const { id, also = [] } of linked) for (const one of also) if (byId.has(one) && byId.get(one)?.type !== 'quotation' && !owner.has(one)) owner.set(one, id)

  // The one that came first has first call on a bill that names neither.
  for (const order of [...linked].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.number.localeCompare(b.number))) {
    const family = chain(order.id).documents.filter(live)
    const mine = family.filter(({ id }) => (owner.get(id) ?? order.id) === order.id)
    // A bill for the balance is for the same goods and the same order as the first.
    const bills = mine.filter(({ type, billsBalanceOfId }) => type === 'invoice' && billsBalanceOfId === undefined)
    const best = (rows: readonly D[]): D | undefined => rows.find(({ id }) => owner.get(id) === order.id) ?? rows[0]
    const bill = best(bills.filter(({ status }) => status !== 'draft')) ?? best(bills)
    if (bill !== undefined) owner.set(bill.id, order.id)
    const of = requestOf.get(links.matches.get(order.id)?.of ?? '')

    // Billed for another order already: that offer is used up.
    const isUsed = family.some(({ id, type }) => type === 'invoice' && (owner.get(id) ?? order.id) !== order.id)
    const offers = isUsed ? [] : mine.filter(({ type }) => type === 'quotation')
    const replaced = new Set(offers.map(({ supersedesId }) => supersedesId))
    const answered = of === undefined ? undefined : liveQuotationFor(of, offers)?.id
    const standing = offers.filter(({ id }) => !replaced.has(id))
    const quotation = standing.find(({ id }) => id === answered) ?? standing[standing.length - 1]

    const isBilled = bill !== undefined && bill.status !== 'draft'
    const from = isBilled ? bill : quotation !== undefined && quotation.status !== 'draft' ? quotation : undefined
    work.set(order.id, {
      order,
      ...(of === undefined ? {} : { of }),
      ...(quotation === undefined ? {} : { quotation }),
      invoice: { step: bill === undefined ? 'todo' : isBilled ? 'done' : 'started', ...(bill === undefined ? {} : { document: bill }) },
      waybill: delivery(documents, from, isBilled, mine.filter(({ type }) => type === 'waybill')),
      finished: isFinished(order),
    })
  }
  return asOne(work)
}

/** The same order, put in twice: its own number, and nothing that says it is somebody else's. */
function isSame(a: RequestRecord, b: RequestRecord): boolean {
  const number = bare(orderNumberOn(a))
  if (number.length < 3 || !/\d/.test(number) || number !== bare(orderNumberOn(b))) return false
  if (a.customerId !== undefined && b.customerId !== undefined) return a.customerId === b.customerId
  // A short number is one that two customers can both have.
  const [one, other] = [a, b].map(({ buyerName = '' }) => buyerName.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
  return number.replace(/\D/g, '').length > 4 || (one !== '' && one === other)
}

const FAR: readonly Step[] = ['todo', 'started', 'part', 'done']
/** What is done for one copy is done for the other, and it is all asked for once. */
function asOne<D>(work: ReadonlyMap<string, Work<D>>): ReadonlyMap<string, Work<D>> {
  const groups: Work<D>[][] = []
  for (const each of work.values()) {
    const group = groups.find(([first]) => first !== undefined && isSame(first.order, each.order))
    if (group === undefined) groups.push([each])
    else group.push(each)
  }
  if (groups.length === work.size) return work
  return new Map(
    groups.flatMap((group) => {
      const main = group.find(({ quotation }) => quotation !== undefined) ?? group[0]
      if (main === undefined || group.length === 1) return group.map((each) => [each.order.id, each] as const)
      const furthest = <K extends 'invoice' | 'waybill'>(kind: K): Work<D>[K] =>
        [main, ...group].reduce((best, each) => (FAR.indexOf(each[kind].step) > FAR.indexOf(best[kind].step) ? each : best))[kind]
      const all = { ...main, invoice: furthest('invoice'), waybill: furthest('waybill'), finished: group.some(({ finished }) => finished), one: main.order.id }
      return group.map(({ order }) => [order.id, { ...all, order }] as const)
    }),
  )
}

function delivery<D extends WorkDocument>(documents: readonly D[], from: D | undefined, isBilled: boolean, waybills: readonly D[]): Work<D>['waybill'] {
  const gone = waybills.filter(isDelivery)
  const last = gone[gone.length - 1]
  const goods = from === undefined ? null : goodsOf(documents, from)
  const known = last === undefined ? {} : { document: last }
  // Nothing on the bill is counted, or it is work and not goods.
  if (isBilled && (goods === null || hasNothingToGo(goods))) return { step: 'done', ...known }
  // One made by hand for this order counts, whatever it was made from.
  if (goods?.outstandingMilli === 0 || gone.some(({ id }) => goods === null || !goods.deliveries.some((trip) => trip.id === id))) return { step: 'done', ...known }
  const draft = waybills.find(({ status }) => status === 'draft')
  const next = from === undefined ? {} : { from }
  if (draft !== undefined) return { step: 'started', document: draft, ...next }
  return { step: last === undefined ? 'todo' : 'part', ...known, ...next }
}

/** One thing to do, for the list of them. An order is one, by the first paper it wants: never one for each. */
export type Job<D> =
  | { readonly kind: 'invoice' | 'waybill'; readonly id: string; readonly work: Work<D> }
  | { readonly kind: 'answer'; readonly id: string; readonly request: RequestRecord }

const isBeingRead = ({ pages }: RequestRecord): boolean => pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting')
const byAge = (a: RequestRecord, b: RequestRecord): number => a.receivedAt.localeCompare(b.receivedAt) || a.number.localeCompare(b.number)

/** One for each order and each request (owner, 30 Dec 2026). Bills first, then goods, then offers: the money that is nearest. The oldest of each is first, and what has a deadline before that. */
export function jobsIn<D extends WorkDocument>(requests: readonly RequestRecord[], documents: readonly D[], work: ReadonlyMap<string, Work<D>>, { ordersOf }: OrderLinks): readonly Job<D>[] {
  const open = [...work.values()].filter(({ order, finished, one }) => !finished && !isBeingRead(order) && (one === undefined || one === order.id)).sort((a, b) => byAge(a.order, b.order))
  const quotations = documents.filter(({ type }) => type === 'quotation')
  return [
    ...open.filter(({ invoice }) => invoice.step !== 'done').map((one) => ({ kind: 'invoice' as const, id: one.order.id, work: one })),
    ...open.filter(({ invoice, waybill }) => invoice.step === 'done' && waybill.step !== 'done').map((one) => ({ kind: 'waybill' as const, id: one.order.id, work: one })),
    ...requests
      // Ordered already: what it wants now is its bill.
      .filter((request) => !ordersOf.has(request.id) && liveQuotationFor(request, quotations) === undefined)
      .sort((a, b) => (a.deadlineAt || '9999').localeCompare(b.deadlineAt || '9999') || byAge(a, b))
      .map((request) => ({ kind: 'answer' as const, id: request.id, request })),
  ]
}
