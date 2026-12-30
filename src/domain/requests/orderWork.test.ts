/** What a purchase order still wants, from the papers there are (owner, 29 Dec 2026). */
import { describe, expect, it } from 'vitest'

import type { LineItem } from '../documents/types'
import { finished, pinned } from './order'
import { orderLinks } from './orderMatch'
import { type WorkDocument, jobsIn, joined, orderWork } from './orderWork'
import { chainOf } from '../documents/chain'
import type { RequestPatch, RequestRecord } from './types'

const LINES: LineItem[] = [{ id: 'l1', description: 'Hydraulic hose', quantityMilli: 12_000, taxable: true }]
const paper = (id: string, type: WorkDocument['type'], more: Partial<WorkDocument> = {}): WorkDocument => ({ id, type, status: 'issued', issuedReference: id.toUpperCase(), lineItems: LINES, ...more })
const record = (id: string, more: Partial<RequestRecord> = {}): RequestRecord => ({
  id, companyId: 'co', number: `REQ-000${id.slice(1)}`, receivedAt: '2026-12-01', changedAt: '2026-12-01T09:00:00Z', lineItems: [], pages: [{ id: `pg_${id}`, text: '', addedAt: '' }], ...more,
})
const order = (id: string, text: string, more: Partial<RequestRecord> = {}): RequestRecord => record(id, { pages: [{ id: `pg_${id}`, text, order: {}, addedAt: '' }], ...more })

const ASKED = record('r1', { buyerReference: 'RFQ 0080743', quotationId: 'q1' })
const YES = order('o2', 'PO No: 4500012345\nRef RFQ 0080743')
const changed = (one: RequestRecord, patch: RequestPatch) => ({ ...one, ...patch }) as RequestRecord
const QUOTE = paper('q1', 'quotation')
const steps = (documents: WorkDocument[], orders = [YES], requests = [ASKED]) => {
  const links = orderLinks(orders, requests, documents)
  const work = orderWork(orders, requests, documents, links)
  const said = (id: string) => [work.get(id)?.invoice.step, work.get(id)?.waybill.step]
  return { work, said, jobs: jobsIn(requests, documents, work, links).map(({ kind, id }) => `${kind}:${id}`) }
}

describe('an order that has just come', () => {
  it('wants its invoice and its waybill, from the quotation it says yes to', () => {
    const { said, work, jobs } = steps([QUOTE])
    expect(said('o2')).toEqual(['todo', 'todo'])
    expect(work.get('o2')).toMatchObject({ quotation: { id: 'q1' }, waybill: { from: { id: 'q1' } }, of: { id: 'r1' } })
    // One order is one job, whatever it wants.
    expect(jobs).toEqual(['invoice:o2'])
    expect(steps([QUOTE, paper('i1', 'invoice', { convertedFromId: 'q1' })]).jobs).toEqual(['waybill:o2'])
  })

  it('has nothing to make a waybill of while there is only a draft', () => {
    expect(steps([{ ...QUOTE, status: 'draft' }]).work.get('o2')?.waybill).toEqual({ step: 'todo' })
  })

  it('stands on the newest revision of the offer', () => {
    expect(steps([QUOTE, paper('q9', 'quotation', { supersedesId: 'q1' })]).work.get('o2')?.quotation?.id).toBe('q9')
  })

  it('is found by our quotation’s number where nobody asked for it in the app', () => {
    const { work } = steps([paper('quo-0007', 'quotation')], [order('o2', 'PO No: 4411\nYour QUO-0007')], [])
    expect(work.get('o2')?.quotation?.id).toBe('quo-0007')
    // Said to be for none, it is not looked for again.
    expect(steps([paper('quo-0007', 'quotation')], [changed(order('o2', ''), pinned(order('o2', 'PO No: 4411\nYour QUO-0007'), ''))], []).work.get('o2')?.quotation).toBeUndefined()
  })
})

describe('what counts as its invoice', () => {
  const bill = paper('i1', 'invoice', { convertedFromId: 'q1' })
  it('is one made from the quotation, once it is issued', () => {
    expect(steps([QUOTE, { ...bill, status: 'draft' }]).said('o2')).toEqual(['started', 'todo'])
    expect(steps([QUOTE, bill]).said('o2')).toEqual(['done', 'todo'])
  })
  it('is wanted again when that one is cancelled', () => expect(steps([QUOTE, { ...bill, status: 'void' }]).said('o2')[0]).toBe('todo'))
  it.each(['Your reference: PO 4500012345', 'LPO No: 4500012345', 'TIN: 12\nYour reference: 4500012345'])('is one written by hand with its number on: %j', (terms) =>
    expect(steps([paper('i1', 'invoice', { terms })], [YES], []).said('o2')[0]).toBe('done'))
  it('is not another number, nor another customer’s order of the same number', () => {
    expect(steps([paper('i1', 'invoice', { terms: 'Your reference: PO 450001234' })], [YES], []).said('o2')[0]).toBe('todo')
    expect(steps([paper('i1', 'invoice', { terms: 'Your reference: PO 4500012345', customerId: 'b' })], [{ ...YES, customerId: 'a' }], []).said('o2')[0]).toBe('todo')
  })
  it('is one order’s and never two', () => {
    const second = order('o3', 'PO No: 4500099999\nRef RFQ 0080743', { receivedAt: '2026-12-05' })
    expect(steps([QUOTE, bill], [second, YES]).said('o2')[0]).toBe('done')
    expect(steps([QUOTE, bill], [second, YES]).said('o3')).toEqual(['todo', 'todo'])
    expect(steps([QUOTE, bill], [second, YES]).work.get('o3')?.quotation).toBeUndefined()
    // Made from the later one, it is the later one's.
    const linked = steps([QUOTE, bill], [{ ...second, quotationId: 'i1' }, YES])
    expect([linked.said('o3')[0], linked.said('o2')[0]]).toEqual(['done', 'todo'])
  })
})

describe('what counts as its waybill', () => {
  const bill = paper('i1', 'invoice', { convertedFromId: 'q1' })
  const trip = (milli: number, more: Partial<WorkDocument> = {}) => paper('w1', 'waybill', { convertedFromId: 'i1', lineItems: [{ ...LINES[0]!, quantityMilli: milli }], ...more })
  it.each([[12_000, 'issued', 'done'], [5_000, 'issued', 'part'], [12_000, 'draft', 'started'], [12_000, 'void', 'todo']] as const)('%i gone, %s: %s', (milli, status, step) =>
    expect(steps([QUOTE, bill, trip(milli, { status })]).said('o2')[1]).toBe(step))
  it('is one that went before the bill', () => expect(steps([QUOTE, trip(12_000, { convertedFromId: 'q1' })]).said('o2')).toEqual(['todo', 'done']))
  it('is one written by hand with its number on', () => {
    const { convertedFromId: _none, ...alone } = trip(12_000, { terms: 'Your reference: PO 4500012345' })
    expect(steps([QUOTE, bill, alone]).said('o2')[1]).toBe('done')
  })
  it('is not wanted for work with nothing to deliver', () => expect(steps([QUOTE, { ...bill, nothingToDeliver: true }]).said('o2')).toEqual(['done', 'done']))
})

describe('the jobs', () => {
  it('stop when somebody says it is done, and start again when they take it back', () => {
    const done = changed(YES, finished(YES, true))
    expect(steps([QUOTE], [done]).jobs).toEqual([])
    // Saying which request it is for does not undo that.
    expect(steps([QUOTE], [changed(done, pinned(done, 'r1'))]).jobs).toEqual([])
    expect(steps([QUOTE], [changed(done, finished(done, false))]).jobs).toHaveLength(1)
  })
  it('have every request with no quotation, the nearest deadline first, and not one that is ordered', () => {
    const open = (id: string, more: Partial<RequestRecord> = {}) => record(id, more)
    const requests = [open('r5', { receivedAt: '2026-11-01' }), open('r6', { deadlineAt: '2026-12-10' }), { ...ASKED, quotationId: undefined } as unknown as RequestRecord, open('r7', { quotationId: 'q1' })]
    expect(steps([QUOTE], [YES], requests).jobs).toEqual(['invoice:o2', 'answer:r6', 'answer:r5'])
  })
  it('have an order put in twice once, and what is done for one copy is done for both', () => {
    const photo = order('o3', 'PURCHASE ORDER No. 4500012345', { receivedAt: '2026-12-02' })
    expect(steps([QUOTE], [YES, photo]).jobs).toEqual(['invoice:o2'])
    expect(steps([QUOTE], [photo, YES]).jobs).toEqual(['invoice:o2'])
    const bill = paper('i1', 'invoice', { convertedFromId: 'q1' })
    expect(steps([QUOTE, bill], [YES, photo]).said('o3')).toEqual(['done', 'todo'])
    expect(steps([QUOTE, bill], [YES, photo]).jobs).toEqual(['waybill:o2'])
    expect(steps([QUOTE], [YES, changed(photo, finished(photo, true))]).jobs).toEqual([])
  })
  it('have two orders that only share a number twice', () => {
    const [a, b] = [order('o2', 'PO No: 4500012345', { customerId: 'a' }), order('o3', 'PO No: 4500012345', { customerId: 'b' })]
    expect(steps([], [a, b], []).jobs).toHaveLength(2)
    const [c, d] = [order('o2', 'PO No: 112', { buyerName: 'Kano Feeds' }), order('o3', 'PO No: 112', { buyerName: 'Okoro & Sons' })]
    expect(steps([], [c, d], []).jobs).toHaveLength(2)
  })
  it('wait for an order to be read', () => {
    const reading = { ...YES, pages: YES.pages.map((page) => ({ ...page, reading: 'waiting' as const })) }
    expect(steps([QUOTE], [reading]).jobs).toEqual([])
  })
})

it('from any paper of it, the order and the request are both reached', () => {
  const documents = [QUOTE, paper('i1', 'invoice', { convertedFromId: 'q1' }), paper('w1', 'waybill', { convertedFromId: 'i1' })]
  const requests = [ASKED, ...joined([YES], documents, orderLinks([YES], [ASKED], documents))]
  for (const id of ['q1', 'i1', 'w1', 'r1']) expect(chainOf(id, { documents, requests, payments: [] }).requests.map((one) => one.id)).toContain('o2')
  expect(chainOf('o2', { documents, requests, payments: [] }).documents.map((one) => one.id)).toEqual(['q1', 'i1', 'w1'])
})
