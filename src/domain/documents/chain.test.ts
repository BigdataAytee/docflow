import { describe, expect, it } from 'vitest'

import { money } from '../money/money'
import type { Payment } from '../payments/ledger'
import { type ChainDocument, type ChainRequest, chainOf } from './chain'

const requests: ChainRequest[] = [{ id: 'req', quotationId: 'quo' }, { id: 'other-req' }]
const documents: ChainDocument[] = [
  { id: 'quo', type: 'quotation' },
  { id: 'inv', type: 'invoice', convertedFromId: 'quo' },
  { id: 'w1', type: 'waybill', convertedFromId: 'inv' },
  { id: 'w2', type: 'waybill', convertedFromId: 'inv' },
  { id: 'rec', type: 'receipt', paymentId: 'pay', linkedInvoiceId: 'inv' },
  { id: 'rest', type: 'invoice', billsBalanceOfId: 'inv' },
  { id: 'stranger', type: 'invoice', convertedFromId: 'gone' },
]
const paid = (id: string, more: Partial<Payment> = {}): Payment => ({
  id, customerId: 'c', amount: money('NGN', 100), paidAt: '2026-01-01T10:00:00Z', method: 'cash', source: 'manual',
  allocations: [{ id: `${id}:inv`, paymentId: id, invoiceId: 'inv', amount: money('NGN', 100) }], ...more,
}) as Payment
const records = { documents, requests, payments: [paid('pay')] }
const everything = ['req', 'quo', 'inv', 'rest', 'w1', 'w2', 'rec', 'pay']
const reach = (id: string) => {
  const chain = chainOf(id, records)
  return [...chain.requests, ...chain.documents, ...chain.payments].map((one) => one.id)
}

describe('every paper of one piece of business, from any of them', () => {
  it.each(everything)('%s reaches all the others, and they reach it', (id) => {
    expect(reach(id).sort()).toEqual(everything.filter((one) => one !== id).sort())
    for (const other of reach(id)) expect(reach(other)).toContain(id)
  })
  it('and nothing that is not part of it', () => {
    expect(reach('stranger')).toEqual([])
    expect(reach('other-req')).toEqual([])
  })
  it('in the order business is done', () => {
    expect(chainOf('req', records).documents.map((one) => one.type)).toEqual(['quotation', 'invoice', 'invoice', 'waybill', 'waybill', 'receipt'])
  })
})
