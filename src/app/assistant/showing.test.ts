import { describe, expect, it } from 'vitest'

import type { AppData } from '../store'
import { shownFor } from './showing'

const paper = (id: string, type: string, issueDate: string, customerId = 'k', more: object = {}) => ({ id, type, status: 'issued', issueDate, issuedReference: id, customerId, lineItems: [{ description: 'Hydraulic hose' }], ...more })
const asked = (id: string, receivedAt: string, buyerName: string) => ({ id, number: `REQ-${id}`, buyerName, buyerReference: `R${id}77`, receivedAt, pages: [], lineItems: [{ description: 'Water pump' }] })
const DATA = {
  loading: false, missing: [], customers: [{ id: 'k', name: 'Okoro & Sons' }, { id: 'g', name: 'Golden Sugar' }],
  documents: [paper('INV-0001', 'invoice', '2026-12-01'), paper('INV-0002', 'invoice', '2026-12-05', 'g'), paper('INV-0003', 'invoice', '2026-12-05'), paper('INV-0004', 'invoice', '2026-12-09', 'k', { status: 'void' }), paper('INV-0005', 'invoice', '2026-11-01'), paper('QUO-0001', 'quotation', '2026-12-02')],
  orders: [asked('0011', '2026-12-03T10:00:00Z', 'Golden Sugar'), asked('0012', '2026-12-04T10:00:00Z', 'Okoro')], requests: [asked('0013', '2026-12-08T10:00:00Z', 'Dangote')],
} as unknown as AppData
const found = (said: string, isFresh = false, data = DATA) => {
  const { ids, whole } = shownFor(said, data, isFresh) ?? {}
  return ids === undefined ? null : [ids.join(' '), whole]
}

describe('the paper that was asked for, found on this device', () => {
  it.each([
    ['can you show me the recent po', '0012'], ['show the current LPO', '0012'], ['open the latest P.O.', '0012'], ['show me the last purchase order from Golden Sugar', '0011'], ['show me the latest request', '0013'], ['show me the last RFQ', '0013'], ['open the last request for quotation', '0013'],
    ['show me the last invoice', 'INV-0003'], ['give me the invoice for Golden Sugar', 'INV-0002'], ['let me see Okoro’s latest invoice', 'INV-0003'], ['show me the quote', 'QUO-0001'], ['bring out INV-0001', 'INV-0001'], ['show me the last document', 'INV-0003'],
    ['show me the recent invoices', 'INV-0003 INV-0002 INV-0001'], ['show me the POs', '0012 0011'],
  ])('%s', (said, ids) => expect(found(said)).toEqual([ids, true]))
  it.each([['summarise the latest PO', '0012'], ['show me INV-0001 and tell me who signed', 'INV-0001'], ['what is on the last invoice?', 'INV-0003']])('and more is wanted beside it: %s', (said, ids) => expect(found(said)).toEqual([ids, false]))
  it.each([
    'show me the unpaid invoices', 'show me the invoice for that PO', 'send the last invoice to Okoro', 'show me how to make an invoice', 'who owes me money?', 'make an invoice for Okoro', 'show me the last receipt', 'show me it', 'show me the last invoice for Bello', 'find the price of the PO online',
  ])('is left to be understood: %s', (said) => expect(found(said, true)).toBeNull())
  it('takes "the invoice" for the newest only where nothing was talked of before', () => expect([found('show me the invoice', true), found('show me the invoice')]).toEqual([['INV-0003', true], null]))
  it('calls nothing the latest out of a list that could not be read', () => expect(found('show me the last invoice', true, { ...DATA, missing: ['documents'] } as AppData)).toBeNull())
})
