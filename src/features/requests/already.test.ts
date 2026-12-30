/** Nothing is kept twice (owner, 30 Dec 2026), and two that are two are never taken for one. */
import { describe, expect, it } from 'vitest'

import { sameDocument } from '../../domain/documents/same'
import type { RequestRecord } from '../../domain/requests/types'
import { inBook } from '../../app/addOnce'
import { heldAlready, likeness, paperIn, paperOf } from './already'

const RFQ = 'REQUEST FOR QUOTATION\nFROM: LAGOS MILLS PLC\nREF: RFQ 0080743\n1  32A66-10101  STARTER ASSY 24V  2 PCS\n2  32A68-00401  ALTERNATOR  1 PCS'
const kept = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'r1', companyId: 'c', number: 'REQ-0001', receivedAt: '2026-12-20', changedAt: '', buyerName: 'Lagos Mills', buyerReference: 'RFQ 0080743',
  lineItems: [{ id: 'a', itemNumber: '32A66-10101', description: 'Starter', quantityMilli: 2000 }, { id: 'b', itemNumber: '32A68-00401', description: 'Alternator', quantityMilli: 1000 }] as never,
  pages: [{ id: 'p', text: '', addedAt: '' }], ...over,
})

describe('an enquiry that is here already', () => {
  it('is the same by its words, and by its number with the same things on it', () => {
    expect(heldAlready(paperIn(RFQ), [kept({ buyerReference: '', lineItems: [], pages: [{ id: 'p', text: RFQ.replaceAll('  ', ' '), addedAt: '' }] })])?.sure).toBe(true)
    expect(heldAlready(paperIn(RFQ), [kept()])?.sure).toBe(true)
  })
  it('is only asked about when one number has other things on it', () => {
    expect(heldAlready(paperIn(RFQ.replace('2 PCS', '9 PCS')), [kept()])?.sure).toBe(false)
  })
  it('is another when the number, the customer or the kind of paper is another', () => {
    expect(heldAlready(paperIn(RFQ.replace('0080743', '0080744')), [kept()])).toBeUndefined()
    expect(likeness({ ...paperOf(kept()), customerId: 'one' }, paperOf(kept({ customerId: 'two' })))).toBeNull()
    expect(heldAlready(paperOf(kept({ buyerReference: '0080743' })), [kept({ buyerReference: '0080743', pages: [{ id: 'p', text: '', addedAt: '', order: {} }] })])).toBeUndefined()
    // A short number two customers can both have.
    expect(likeness(paperOf(kept({ buyerReference: '12' })), paperOf(kept({ buyerReference: '12', buyerName: 'Okoro' })))).toBeNull()
  })
})

describe('a document just like another', () => {
  const made = { id: '1', type: 'invoice' as const, status: 'issued', customerId: 'k', issueDate: '2026-12-30', currency: 'NGN', lineItems: [{ description: 'Pump', quantityMilli: 1000, unitPriceMinor: 500 }] }
  it('is found, and not where anything on it differs or it was meant', () => {
    expect(sameDocument({ ...made, id: '2' }, [made])).toBe(made)
    for (const over of [{ issueDate: '2026-12-29' }, { customerId: 'z' }, { type: 'quotation' as const }, { supersedesId: '1' }, { convertedFromId: 'q' }, { lineItems: [{ description: 'Pump', quantityMilli: 1000, unitPriceMinor: 501 }] }])
      expect(sameDocument({ ...made, id: '2', ...over }, [made]), JSON.stringify(over)).toBeUndefined()
    expect(sameDocument({ ...made, id: '2' }, [{ ...made, status: 'void' }])).toBeUndefined()
  })
})

describe('a customer typed in by hand', () => {
  const held = { id: 'k', companyId: 'c', kind: 'company' as const, name: 'Okoro Stores', phone: '0803 555 0101', labels: [] }
  const typed = (name: string, phone?: string) => inBook({ kind: 'company', name, labels: [], ...(phone === undefined ? {} : { phone }) }, [held])
  it('is the one in the book, unless the number says it is somebody else', () => {
    expect(typed('okoro  stores')).toBe(held)
    expect(typed('Okoro', '+234 803 555 0101')).toBe(held)
    expect(typed('Okoro Stores', '0809 111 2222')).toBeUndefined()
    expect(typed('Bello Ventures', '0803 555 0101')).toBeUndefined()
  })
})
