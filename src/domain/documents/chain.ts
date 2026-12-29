/**
 * Every paper of one piece of business, from any of them.
 *
 * Request, quotation, invoice, waybills, payments, receipts. Each link is
 * written once, on the newer record, because an issued one is never written to.
 * Read here as belonging to both ends, so a way in one direction is always a
 * way back.
 */
import type { DocumentType } from './types'
import { type Payment, effectivePayments } from '../payments/ledger'

export interface ChainDocument {
  readonly id: string
  readonly type: DocumentType
  readonly convertedFromId?: string
  readonly linkedInvoiceId?: string
  readonly billsBalanceOfId?: string
  readonly supersedesId?: string
  readonly paymentId?: string
}
export interface ChainRequest {
  readonly id: string
  readonly quotationId?: string
  /** What else it is known to belong with: an order's request, and the papers with its number on. */
  readonly also?: readonly string[]
}

export interface Chain<D, R> {
  readonly requests: readonly R[]
  /** In the order business is done: offers, bills, deliveries, receipts. */
  readonly documents: readonly D[]
  readonly payments: readonly Payment[]
}

const ORDER: readonly DocumentType[] = ['quotation', 'invoice', 'waybill', 'receipt']

export interface ChainRecords<D, R> {
  readonly documents: readonly D[]
  readonly requests: readonly R[]
  readonly payments: readonly Payment[]
}

export const chainOf = <D extends ChainDocument, R extends ChainRequest>(id: string, records: ChainRecords<D, R>): Chain<D, R> => chainsIn(records)(id)

/** The same for many of them, with everything read once. */
export function chainsIn<D extends ChainDocument, R extends ChainRequest>(records: ChainRecords<D, R>): (id: string) => Chain<D, R> {
  const payments = effectivePayments(records.payments)
  const known = new Set([...records.documents, ...records.requests, ...payments].map((one) => one.id))
  const next = new Map<string, string[]>()
  const join = (a: string, b: string | undefined): void => {
    // A link to something that is not here is not a way anywhere.
    if (b === undefined || !known.has(b)) return
    next.set(a, [...(next.get(a) ?? []), b])
    next.set(b, [...(next.get(b) ?? []), a])
  }
  for (const document of records.documents) {
    join(document.id, document.convertedFromId)
    join(document.id, document.linkedInvoiceId)
    join(document.id, document.billsBalanceOfId)
    join(document.id, document.supersedesId)
    join(document.id, document.paymentId)
  }
  for (const request of records.requests) {
    join(request.id, request.quotationId)
    for (const one of request.also ?? []) join(request.id, one)
  }
  for (const payment of payments) for (const { invoiceId } of payment.allocations) join(payment.id, invoiceId)

  return (id) => {
    const reached = new Set([id])
    for (const at of reached) for (const one of next.get(at) ?? []) reached.add(one)
    reached.delete(id)

    const here = <T extends { readonly id: string }>(rows: readonly T[]): T[] => rows.filter((row) => reached.has(row.id))
    return {
      requests: here(records.requests),
      documents: here(records.documents).sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)),
      payments: here(payments),
    }
  }
}
