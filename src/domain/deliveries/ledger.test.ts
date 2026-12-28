import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import type { LineItem } from '../documents/types'
import { type GoodsDocument, awaitingDelivery, goingOut, goodsOf, isConfirmed, leftAfter, orderOf } from './ledger'

const line = (id: string, count: number, description = id): LineItem => ({ id, description, quantityMilli: count * 1000, taxable: true })
const invoice = (lines: LineItem[], more: Partial<GoodsDocument> = {}): GoodsDocument => ({ id: 'inv', type: 'invoice', status: 'issued', lineItems: lines, ...more })
const waybill = (id: string, lines: LineItem[], more: Partial<GoodsDocument> = {}): GoodsDocument => ({
  id, type: 'waybill', status: 'issued', convertedFromId: 'inv', lineItems: lines, ...more,
})
const quotation = (id: string, lines: LineItem[], more: Partial<GoodsDocument> = {}): GoodsDocument => ({ id, type: 'quotation', status: 'accepted', lineItems: lines, ...more })
const owed = (documents: GoodsDocument[], id = 'inv') => goodsOf(documents, documents.find((one) => one.id === id) as GoodsDocument)

describe('an invoice with nothing to deliver', () => {
  const one = (more: Partial<GoodsDocument>): GoodsDocument => ({ id: 'a', type: 'invoice', status: 'issued', lineItems: [{ id: 'l', description: 'Repair', quantityMilli: 1000, taxable: true }], ...more })
  it('is not awaiting delivery, and a waybill that did go out says otherwise', () => {
    expect(awaitingDelivery([one({ nothingToDeliver: true })])).toEqual([])
    expect(awaitingDelivery([one({ nothingToDeliver: false })])).toHaveLength(1)
    const two = [one({ nothingToDeliver: true, lineItems: [{ id: 'l', description: 'Repair', quantityMilli: 3000, taxable: true }] }), one({ id: 'w', type: 'waybill', convertedFromId: 'a' })]
    expect(awaitingDelivery(two)).toMatchObject([{ outstandingMilli: 2000 }])
  })
})

describe('an invoice cancelled and made again', () => {
  it('has what went out on the first counted on the second, and never goes round for ever', () => {
    const first = invoice([line('a', 5)], { status: 'void' })
    const second = invoice([line('a', 5)], { id: 'again', supersedesId: 'inv' })
    const trip = waybill('w', [line('a', 3)])
    expect(owed([first, second, trip], 'again')).toMatchObject({ deliveredMilli: 3000, outstandingMilli: 2000 })
    const third = invoice([line('a', 5)], { id: 'third', supersedesId: 'again' })
    expect(owed([first, { ...second, status: 'void' }, third, trip], 'third')?.deliveredMilli).toBe(3000)
    // One that is only a draft has not taken its place, and a bill for the rest never does.
    expect(owed([first, { ...second, status: 'draft' }, trip], 'inv') ?? null).toBeNull()
    const round = [{ ...first, supersedesId: 'again' }, { ...second, status: 'void' }, trip]
    expect(awaitingDelivery(round)).toEqual([])
  })
})

describe('goods owed are what was ordered less what went out', () => {
  it('4 of 5 today and the fifth next week, on two waybills', () => {
    const order = invoice([line('a', 5)])
    expect(owed([order])).toMatchObject({ state: 'not_delivered', outstandingMilli: 5000 })
    const first = waybill('w1', [line('a', 4)])
    expect(owed([order, first])).toMatchObject({ state: 'partly_delivered', deliveredMilli: 4000, outstandingMilli: 1000 })
    const both = owed([order, first, waybill('w2', [line('a', 1)])])
    expect(both).toMatchObject({ state: 'delivered', outstandingMilli: 0 })
    expect(both?.deliveries.map((one) => one.id)).toEqual(['w1', 'w2'])
  })

  it('a cancelled or deleted waybill gives its quantities back, and a draft never took them', () => {
    const order = invoice([line('a', 5)])
    expect(owed([order, waybill('w1', [line('a', 4)], { status: 'void' })])?.outstandingMilli).toBe(5000)
    expect(owed([order, waybill('w1', [line('a', 4)], { status: 'draft' })])?.outstandingMilli).toBe(5000)
    expect(owed([order, waybill('w1', [line('a', 4)])])?.outstandingMilli).toBe(1000)
  })

  it('is ordered less delivered for any number of waybills, whatever order they are held in', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 50 }), { minLength: 1, maxLength: 5 }),
        fc.array(fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 5, maxLength: 5 }), { maxLength: 6 }),
        fc.array(fc.constantFrom('issued', 'dispatched', 'delivered', 'void', 'draft'), { minLength: 6, maxLength: 6 }),
        (ordered, trips, statuses) => {
          const order = invoice(ordered.map((count, index) => line(`l${index}`, count)))
          const waybills = trips.map((counts, index) =>
            waybill(`w${index}`, ordered.map((_, at) => line(`l${at}`, counts[at] as number)), { status: statuses[index] as string }),
          )
          const went = (at: number) => trips.reduce((total, counts, index) => (['void', 'draft'].includes(statuses[index] as string) ? total : total + (counts[at] as number)), 0)
          const left = ordered.map((count, at) => Math.max(0, count - went(at)) * 1000)
          for (const documents of [[order, ...waybills], [...waybills].reverse().concat(order)]) {
            const goods = owed(documents)
            expect(goods?.lines.map((one) => one.outstandingMilli)).toEqual(left)
            expect((goods?.deliveredMilli ?? 0) + (goods?.outstandingMilli ?? 0)).toBe(goods?.orderedMilli)
            // The card on Home is a count of the same thing.
            expect(awaitingDelivery(documents).length).toBe(left.some((one) => one > 0) ? 1 : 0)
          }
        },
      ),
    )
  })

  it('a line typed again by hand is known by its words, and something never ordered delivers nothing', () => {
    const order = invoice([line('a', 5, 'Cement 50kg')])
    expect(owed([order, waybill('w1', [line('new', 2, ' cement 50KG')])])?.outstandingMilli).toBe(3000)
    expect(owed([order, waybill('w1', [line('new', 2, 'Sand')])])?.outstandingMilli).toBe(5000)
  })

  it('two lines of the same thing are filled one after the other', () => {
    const order = invoice([line('a', 2, 'Bolt'), line('b', 3, 'Bolt')])
    const goods = owed([order, waybill('w1', [line('x', 4, 'Bolt')])])
    expect(goods?.lines.map((one) => one.deliveredMilli)).toEqual([2000, 2000])
  })
})

describe('which order a delivery answers', () => {
  const lines = [line('a', 5)]
  it('a waybill made from the quotation counts on the invoice that quotation became', () => {
    const offer = quotation('quo', lines)
    const gone = waybill('w1', [line('a', 2)], { convertedFromId: 'quo' })
    expect(orderOf([offer, gone], gone)?.id).toBe('quo')
    expect(awaitingDelivery([offer, gone]).map(({ order }) => order.id)).toEqual(['quo'])
    // An offer nothing has gone out on is not an order yet.
    expect(awaitingDelivery([offer])).toEqual([])
    const billed = invoice(lines, { convertedFromId: 'quo' })
    const all = [offer, gone, billed]
    expect(awaitingDelivery(all).map(({ order, outstandingMilli }) => [order.id, outstandingMilli])).toEqual([['inv', 3000]])
    expect(goodsOf(all, offer)?.order.id).toBe('inv')
  })
  it('through every revision of the quotation', () => {
    const first = quotation('q1', lines)
    const second = quotation('q2', lines, { supersedesId: 'q1' })
    const gone = waybill('w1', [line('a', 2)], { convertedFromId: 'q1' })
    expect(orderOf([first, second, gone], gone)?.id).toBe('q2')
    const billed = invoice(lines, { convertedFromId: 'q2' })
    expect(goodsOf([first, second, gone, billed], billed)?.outstandingMilli).toBe(3000)
  })
  it('delivered first and billed after', () => {
    const gone = waybill('w1', [line('a', 5)], {})
    const { convertedFromId: _none, ...alone } = gone
    expect(orderOf([alone], alone)).toBeNull()
    expect(owed([alone, invoice(lines, { convertedFromId: 'w1' })])?.state).toBe('delivered')
  })
  it('delivered on an offer, and billed from that delivery', () => {
    const offer = quotation('quo', lines)
    const gone = waybill('w1', [line('a', 2)], { convertedFromId: 'quo' })
    const billed = invoice(lines, { convertedFromId: 'w1' })
    expect(awaitingDelivery([offer, gone, billed]).map(({ order, outstandingMilli }) => [order.id, outstandingMilli])).toEqual([['inv', 3000]])
  })
  it('a bill for the rest of the money is the same goods, not more of them', () => {
    const rest = invoice(lines, { id: 'rest', billsBalanceOfId: 'inv' })
    const order = invoice(lines)
    expect(awaitingDelivery([order, rest]).map((goods) => goods.order.id)).toEqual(['inv'])
    expect(goodsOf([order, rest], rest)?.order.id).toBe('inv')
  })
  it('a cancelled invoice is no order, and its deliveries follow the one billed again', () => {
    const offer = quotation('quo', lines)
    const gone = waybill('w1', [line('a', 2)])
    const cancelled = invoice(lines, { status: 'void', convertedFromId: 'quo' })
    expect(awaitingDelivery([cancelled])).toEqual([])
    const again = invoice(lines, { id: 'again', convertedFromId: 'quo' })
    expect(goodsOf([offer, gone, cancelled, again], again)?.outstandingMilli).toBe(3000)
  })
})

describe('never more than was ordered', () => {
  const order = invoice([line('a', 5, 'Bolt'), line('b', 1, 'Nut')])
  const first = waybill('w1', [line('a', 4)])
  const next = (lines: LineItem[]) => waybill('w2', lines, { status: 'draft' })
  const problems = (documents: GoodsDocument[], draft: GoodsDocument) => [...goingOut(documents, draft, draft.lineItems).values()].map((one) => one.problem)

  it('refuses the one too many, and says what is left', () => {
    const draft = next([line('a', 2)])
    expect(goingOut([order, first, draft], draft, draft.lineItems).get('a')).toEqual({ orderedMilli: 5000, goneMilli: 4000, leftMilli: 1000, problem: 'too_many' })
    expect(problems([order, first, next([line('a', 1)])], next([line('a', 1)]))).toEqual([null])
  })
  it('and two lines of the same thing on one waybill', () => {
    const draft = next([line('a', 1), line('x', 1, 'bolt')])
    expect(problems([order, first, draft], draft)).toEqual(['too_many', 'too_many'])
  })
  it('and something that was never ordered', () => {
    const draft = next([line('z', 1, 'Paint')])
    expect(problems([order, draft], draft)).toEqual(['not_ordered'])
  })
  it('a waybill never counts against itself', () => {
    expect(goingOut([order, first], first, first.lineItems).get('a')?.problem).toBeNull()
  })
  it('a delivery that answers no order is not limited by one', () => {
    const { convertedFromId: _none, ...alone } = next([line('z', 9)])
    expect(goingOut([order, alone], alone, alone.lineItems).size).toBe(0)
    expect(leftAfter([order, alone], alone, alone.lineItems)).toBeNull()
  })
  it('says what will still follow, and nothing when it is complete', () => {
    const part = next([line('a', 1)])
    expect(leftAfter([order, first, part], part, part.lineItems)?.map((one) => [one.description, one.outstandingMilli])).toEqual([['Nut', 1000]])
    const rest = next([line('a', 1), line('b', 1)])
    expect(leftAfter([order, first, rest], rest, rest.lineItems)).toEqual([])
  })
})

it('a signed delivery is confirmed and an unsigned one is still a delivery', () => {
  expect(isConfirmed(waybill('w', [], { status: 'delivered' }))).toBe(true)
  expect(isConfirmed(waybill('w', [], { status: 'dispatched' }))).toBe(false)
  expect(isConfirmed(waybill('w', [], { status: 'void', signedAt: '2026-01-01' }))).toBe(false)
})
