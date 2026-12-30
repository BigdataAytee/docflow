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

/** Two of one day, one put in after the other, and the older being worked on. */
const page = (addedAt: string, text = '') => ({ id: addedAt, addedAt, text })
const DAY = {
  ...DATA, orders: [],
  requests: [
    { ...asked('0021', '2026-12-30', 'Dangote'), pages: [page('2026-12-30T14:20:00Z')] },
    { ...asked('0009', '2026-12-30', 'Honey Mills'), pages: [page('2026-12-30T15:05:00Z')] },
    { ...asked('0003', '2026-12-29', 'Bare'), lineItems: [], pages: [page('2026-12-29T09:00:00Z')] },
  ],
} as unknown as AppData
const talkedOf = (said: string, seen: readonly string[]) => {
  const { ids, whole, table } = shownFor(said, DAY, false, seen) ?? {}
  return ids === undefined ? null : [ids.join(' '), whole, table === true]
}

describe('the latest is the last to come in (owner, 30 Dec 2026)', () => {
  it.each([
    'show me the latest request', 'give me the latest', 'the latest one', 'what is the latest request?', 'bring out the latest chat', 'show me the latest one I uploaded', 'the most recent request that came in', 'open the newest', 'ok now show me the last one I added', 'show it, the latest one',
  ])('%s, and never the one being worked on', (said) => expect(talkedOf(said, ['0021'])).toEqual(['0009', true, false]))
  it('is the newest document while a document is talked of', () => expect(talkedOf('show me the latest one', ['INV-0001'])).toEqual(['INV-0003', true, false]))
  it('leaves what is to be done with it to be understood', () => expect(['quote the latest request', 'make a quotation for the latest one', 'who sent the latest request?', 'how much is the latest one worth'].map((said) => talkedOf(said, ['0021']))).toEqual([null, null, null, null]))
  it('takes "the request" for the one being talked of', () => expect([talkedOf('show me the request', ['0021']), talkedOf('show me the request', [])]).toEqual([['0021', true, false], null]))
})

describe('what is on a request, in a table', () => {
  it.each([
    'Make a table for me on it', 'Display it for me in tabe', 'show it in a table', 'put it in a tabular form', 'make it a table', 'can you arrange it in a table for me please',
    'bring out the content of the request for me and arrange everything in a table for me',
  ])('%s', (said) => expect(talkedOf(said, ['0021'])).toEqual(['0021', true, true]))
  it('is of the latest where that is asked for', () => expect(talkedOf('show me the latest request in a table', ['0021'])).toEqual(['0009', true, true]))
  it('is left to be worked out where the app cannot make one of it', () =>
    expect(['put the unpaid invoices in a table', 'make a table of what Okoro owes', 'show INV-0001 in a table', 'show REQ-0003 in a table'].map((said) => talkedOf(said, ['0021']))).toEqual([null, null, null, null]))
  it('is not a table that is for sale', () => expect(['quote 5 tables for Okoro', 'make an invoice for a table at 9,000', 'I need a quotation for a table top', 'make a quotation for a wooden table'].map((said) => talkedOf(said, ['0021']))).toEqual([null, null, null, null]))
})
