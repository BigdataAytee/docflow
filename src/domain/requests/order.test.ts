/** Purchase orders: what they are called, and which request each one answers. */
import { describe, expect, it } from 'vitest'

import { apart, isOrder, looksLikeOrder, orderNumberIn, orderTitle, pinned, saidFor, turned } from './order'
import { matchOrder, orderLinks } from './orderMatch'
import { titleOf } from './title'
import type { RequestLine, RequestRecord } from './types'

const line = (description: string, itemNumber?: string): RequestLine => ({ description, quantityMilli: 1_000, ...(itemNumber === undefined ? {} : { itemNumber }) })
const record = (id: string, text: string, more: Partial<RequestRecord> = {}): RequestRecord => ({
  id, companyId: 'co', number: `REQ-${id.padStart(4, '0')}`, receivedAt: '2026-12-01', changedAt: '2026-12-01T09:00:00Z', lineItems: [],
  pages: [{ id: `pg_${id}`, text, addedAt: '2026-12-01T09:00:00Z' }], ...more,
})
const order = (id: string, text: string, more: Partial<RequestRecord> = {}): RequestRecord => {
  const made = record(id, text, more)
  return { ...made, pages: made.pages.map((page) => ({ ...page, order: {} })) }
}
const NONE = new Map()
const answer = (id: string, issuedReference: string, status = 'issued') => ({ id, type: 'quotation', status, issuedReference })

describe('the number of an order', () => {
  it.each([
    ['ACME LTD   Purchase Order No: 4500012345', 'PO 4500012345'],
    ['P.O. No. 00123\nDate 12/12/2026', 'PO 00123'],
    ['PO Number\n4500067890', 'PO 4500067890'],
    ['PO Date: 12/12/2026\nPO# AB-77/2026', 'PO AB-77/2026'],
    ['PURCHASE ORDER\nPO No: 4500012345', 'PO 4500012345'],
    ['PURCHASE ORDER 0004411', 'PO 0004411'],
    ['L.P.O. No: 8891', 'LPO 8891'],
    ['Order No: 5512', 'PO 5512'],
  ])('is read from %j', (words, number) => expect(orderNumberIn(words)).toBe(number))

  it.each(['P.O. Box 1234, Lagos', 'Kindly order 20 bags', 'PO date 12/12/2026', 'Export 4500012', 'In order 1500 bags', 'Purchase order'])('is not made up from %j', (words) =>
    expect(orderNumberIn(words)).toBeUndefined())

  it('is its name at once, with ours only where there is none', () => {
    expect(titleOf(order('7', 'Purchase Order No: 4500012345'))).toBe('PO 4500012345')
    expect(titleOf(order('7', 'thank you'))).toBe('PO-0007')
    expect(titleOf(order('7', 'Purchase Order No: 45000', { buyerReference: 'PO 9' }))).toBe('PO 9')
    const offered = order('7', '')
    expect(orderTitle({ ...offered, pages: offered.pages.map((page) => ({ ...page, details: { state: 'offered', found: { buyerReference: '4411', lineItems: [] } } })) })).toBe('PO 4411')
  })
})

describe('what is taken for an order', () => {
  it.each(['ACME LTD\nPURCHASE ORDER\nNo 1', 'Local Purchase Order\nTo: us', 'Acme Ltd   PURCHASE ORDER   No 12'])('%j is one', (words) => expect(looksLikeOrder(words)).toBe(true))
  it.each(['Request for quotation\nPURCHASE ORDER terms apply', 'Please quote. A purchase order will follow', 'Purchase order will follow once approved', 'RFQ 123\n20 bags'])('%j is not', (words) =>
    expect(looksLikeOrder(words)).toBe(false))

  it('is told apart from the requests, and turned into one and back', () => {
    const request = record('1', 'RFQ No: 080743\nPurchase Order No: 4411', { buyerReference: '080743' })
    const became = { ...request, ...turned(request, 'order', () => '080743') } as RequestRecord
    expect([isOrder(became), became.buyerReference]).toEqual([true, 'PO 4411'])
    const list = [request, { ...became, id: '2' }]
    expect(apart(list).requests.map(({ id }) => id)).toEqual(['1'])
    expect(apart(list).orders.map(({ id }) => id)).toEqual(['2'])
    const back = { ...became, ...turned(became, 'request', () => '080743') } as RequestRecord
    expect([isOrder(back), back.buyerReference]).toEqual([false, '080743'])
  })
})

describe('which request it is for', () => {
  const hose = record('1', '', { buyerReference: 'RFQ 0080743', lineItems: [line('Hydraulic hose', '32A66-10101'), line('Fuel filter', 'P012717')], customerId: 'a' })
  const sheets = record('2', '', { buyerReference: 'PR 99120', lineItems: [line('Roofing sheets long span'), line('Roofing nails')], customerId: 'b', quotationId: 'q2' })

  it.each(['Your ref RFQ 0080743', 'As per 0080743.', 'Ref: RFQ-0080743/A', 'against RFQ No.80743'])('is the one whose number is on it: %j', (words) =>
    expect(matchOrder(order('9', words), [hose, sheets], NONE)).toMatchObject({ of: '1', said: false }))

  it('is the one whose quotation is on it, while that quotation stands', () => {
    const it = order('9', 'With reference to your QUO-0007 of last week')
    expect(matchOrder(it, [hose, sheets], new Map([['q2', answer('q2', 'QUO-0007')]])).of).toBe('2')
    expect(matchOrder(it, [hose, sheets], new Map([['q2', answer('q2', 'QUO-0007', 'void')]])).of).toBeUndefined()
  })

  it('is found by the part numbers ordered, or by who ordered the same things', () => {
    expect(matchOrder(order('9', '32A66-10101 Hose 12\nP012717 filter 6'), [hose, sheets], NONE).of).toBe('1')
    expect(matchOrder(order('9', '40 roofing sheets, long span and nails for roofing', { customerId: 'b' }), [hose, sheets], NONE).of).toBe('2')
  })

  it('is asked about where two could be it, and not made up where none is', () => {
    const twin = { ...hose, id: '3', buyerReference: 'RFQ 5551234' }
    expect(matchOrder(order('9', '32A66-10101 Hose 12\nP012717 filter 6'), [hose, twin], NONE)).toEqual({ said: false, likely: ['1', '3'] })
    expect(matchOrder(order('9', 'Something else, 12 of them, in 2026', { customerId: 'c' }), [hose, sheets], NONE)).toEqual({ said: false, likely: [] })
  })

  it('does not take a year, a quantity or a short number for a reference', () => {
    for (const buyerReference of ['2026', '12', 'RFQ 40']) expect(matchOrder(order('9', '40 bags, 12 days, December 2026'), [record('1', '', { buyerReference })], NONE).of).toBeUndefined()
  })

  it('is not given to another customer over the same goods', () =>
    expect(matchOrder(order('9', '32A66-10101 Hose\nP012717 filter', { customerId: 'z' }), [hose], NONE).of).toBeUndefined())

  it('is the one somebody said, whatever it looks like, until that is gone', () => {
    const it = order('9', 'Your ref RFQ 0080743')
    const told = { ...it, ...pinned(it, '2') } as RequestRecord
    expect(saidFor(told)).toBe('2')
    expect(matchOrder(told, [hose, sheets], NONE)).toMatchObject({ of: '2', said: true })
    expect(matchOrder(told, [hose], NONE)).toMatchObject({ of: '1', said: false })
    expect(matchOrder({ ...it, ...pinned(it, '') } as RequestRecord, [hose], NONE)).toEqual({ said: true, likely: [] })
  })

  it('is told by the request too, and by one that came in after it', () => {
    const it = order('9', 'Your ref RFQ 0080743')
    expect(orderLinks([it], [sheets], []).ordersOf.size).toBe(0)
    expect(orderLinks([it], [hose, sheets], []).ordersOf.get('1')).toEqual([it])
  })
})
