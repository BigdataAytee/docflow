import { describe, expect, it } from 'vitest'

import type { DocumentRecord } from '../../data/repositories'
import { goodsOf } from '../../domain/deliveries/ledger'
import { nextWaybill } from './next'

const base = { companyId: 'c', currency: 'NGN', issuedReference: 'X', frozenLabels: null, totalMinor: 0 }
const item = (id: string, count: number) => ({ id, description: id, quantityMilli: count * 1000, unitPriceMinor: 5000, taxable: true })
const invoice = { ...base, id: 'inv', type: 'invoice', status: 'issued', customerId: 'cus', lineItems: [item('a', 5), item('b', 2)] } as DocumentRecord
const waybill = (id: string, count: number, status = 'issued', from = 'inv') =>
  ({ ...base, id, type: 'waybill', status, convertedFromId: from, deliveryAddress: 'Site gate', lineItems: [{ id: 'a', description: 'a', quantityMilli: count * 1000, taxable: true }] }) as DocumentRecord
const options = { today: '2026-12-26', deviceId: 'd1', customerAddress: '1 Broad St' }
const make = (documents: DocumentRecord[], from = invoice) => {
  const next = nextWaybill(documents, from, options)
  if (next.kind !== 'make') throw new Error(next.kind)
  return next
}

describe('the next waybill of an order', () => {
  it('holds everything still owed at full quantity, with no price and nothing left to type', () => {
    const { draft } = make([invoice])
    expect(draft).toMatchObject({ convertedFromId: 'inv', customerId: 'cus', deliveryAddress: '1 Broad St', issueDate: '2026-12-26', dispatchDate: '2026-12-26' })
    expect(draft.lineItems).toEqual([
      { id: 'a', description: 'a', quantityMilli: 5000, taxable: true },
      { id: 'b', description: 'b', quantityMilli: 2000, taxable: true },
    ])
  })
  it('and after a delivery, only what is left, to the same place', () => {
    const { draft } = make([invoice, waybill('w1', 5)])
    expect(draft.lineItems.map((line) => [line.id, line.quantityMilli])).toEqual([['b', 2000]])
    expect(draft.deliveryAddress).toBe('Site gate')
  })
  it('is one for each trip, and the same one for the same tap', () => {
    expect(make([invoice]).key).toBe(make([invoice]).key)
    expect(make([invoice, waybill('w1', 1)]).key).not.toBe(make([invoice]).key)
    expect(make([invoice, waybill('w1', 1, 'void')]).key).not.toBe(make([invoice]).key)
  })
  it('opens the one already started, whichever paper it was started from', () => {
    expect(nextWaybill([invoice, waybill('w1', 1, 'draft')], invoice, options)).toEqual({ kind: 'open', id: 'w1' })
    const quotation = { ...invoice, id: 'quo', type: 'quotation', status: 'accepted' } as DocumentRecord
    const billed = { ...invoice, convertedFromId: 'quo' } as DocumentRecord
    expect(nextWaybill([quotation, billed, waybill('w1', 1, 'draft', 'quo')], billed, options)).toEqual({ kind: 'open', id: 'w1' })
    // From the quotation it became an invoice of, it answers the invoice.
    expect(make([quotation, billed], quotation).draft.convertedFromId).toBe('inv')
  })
  it('is nothing when nothing is owed', () => {
    const only = { ...invoice, lineItems: [item('a', 5)] } as DocumentRecord
    expect(goodsOf([only, waybill('w1', 5)], only)?.state).toBe('delivered')
    expect(nextWaybill([only, waybill('w1', 5)], only, options)).toEqual({ kind: 'none' })
  })
})
