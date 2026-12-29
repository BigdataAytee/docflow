import { describe, expect, it } from 'vitest'

import type { Customer } from '../../data/repositories'
import { namedOn, partyOn } from '../../domain/documents/letterParty'
import { validateForIssue, type DocumentDraft } from './builder'
import { asLettered, fromLetter, writtenFor } from './onLetter'

const book = (more: Partial<Customer> = {}): Customer[] => [{ id: 'cus_1', companyId: 'c', kind: 'company', name: 'Okoro & Sons', labels: [], ...more }]
const draft = (more: Partial<DocumentDraft> = {}): DocumentDraft => ({ type: 'quotation', currency: 'NGN', issueDate: '2026-12-29', lineItems: [{ id: 'l', description: 'Hose', quantityMilli: 1000, unitPriceMinor: 5, taxable: true }], ...more })
const context = { enabledPaymentMethodCount: 1, paymentIsRecorded: false, signatureRequired: false }
const wanting = (one: DocumentDraft): string[] => validateForIssue(one, context).map(({ field }) => field)

describe('who a letter is to', () => {
  it.each([
    ['The Procurement Manager\nDelta Mills Ltd\n2 Dock Road,\nApapa', 'Delta Mills Ltd', '2 Dock Road,\nApapa'],
    ['Delta Mills Ltd, 2 Dock Road, Apapa', 'Delta Mills Ltd', '2 Dock Road, Apapa'],
    ['Attn: The Store Manager\nDelta Mills, Ltd\nKm 4 Ikorodu Road', 'Delta Mills, Ltd', 'Km 4 Ikorodu Road'],
    ['The Chief Accountant\nMr. Bola Ade,\nPlot 9 Allen Avenue', 'Mr. Bola Ade', 'Plot 9 Allen Avenue'],
    ['Broad Street Traders Ltd\nLagos', 'Broad Street Traders Ltd', 'Lagos'],
  ])('is read off it: %j', (text, name, address) => {
    expect(partyOn(text)).toMatchObject({ name, address })
  })
  it.each(['', 'The Procurement Manager', 'The Procurement Manager\n12 Allen Avenue\nIkeja', 'Plot 9, Trans-Amadi'])('is nobody where no name is on it: %j', (text) => {
    expect(partyOn(text)).not.toHaveProperty('name')
  })
  it('puts a chosen name with what was written, and says it once', () => {
    expect(namedOn('The Procurement Manager\n12 Allen Avenue', 'Okoro & Sons')).toBe('The Procurement Manager\nOkoro & Sons\n12 Allen Avenue')
    expect(namedOn('The Procurement Manager\nOkoro & Sons\n12 Allen Avenue', 'Okoro & Sons')).toBe('The Procurement Manager\nOkoro & Sons\n12 Allen Avenue')
  })
})

describe('a letterhead that says who and where', () => {
  const deliveryAddress = 'The Procurement Manager\nDelta Mills Ltd\n2 Dock Road, Apapa'
  it('is not asked who it is for again, and is on no other design', () => {
    expect(wanting(draft({ deliveryAddress }))).toEqual(['party'])
    expect(wanting(asLettered(draft({ deliveryAddress }), 'sikky', []))).toEqual([])
    expect(wanting(asLettered(draft({ deliveryAddress }), 'classic', []))).toEqual(['party'])
    expect(fromLetter(draft({ deliveryAddress }), 'sikky', [])).toEqual({ add: { name: 'Delta Mills Ltd', address: '2 Dock Road, Apapa' } })
  })
  it('is somebody in the book when it names them, whose missing address is kept', () => {
    const written = draft({ deliveryAddress: 'OKORO & SONS,\n5 Creek Road' })
    expect(fromLetter(written, 'sikky', book())).toEqual({ customerId: 'cus_1', keepAddress: { id: 'cus_1', address: '5 Creek Road' } })
    expect(fromLetter(written, 'sikky', book({ address: 'Elsewhere' }))).toEqual({ customerId: 'cus_1' })
  })
  it('never makes a customer out of an address', () => {
    expect(wanting(asLettered(draft({ deliveryAddress: 'The Procurement Manager\n12 Allen Avenue' }), 'sikky', []))).toEqual(['party'])
  })
  it('sends a waybill where the page already says it goes', () => {
    const waybill = draft({ type: 'waybill', customerId: 'cus_1', dispatchDate: '2026-12-29', lineItems: [{ id: 'l', description: 'Hose', quantityMilli: 1000, taxable: true }] })
    expect(wanting(waybill)).toEqual(['delivery_address'])
    expect(wanting(asLettered(waybill, 'sikky', book({ address: '5 Creek Road' })))).toEqual([])
    expect(wanting(asLettered(waybill, 'sikky', book()))).toEqual(['delivery_address'])
    expect(wanting(asLettered(waybill, 'classic', book({ address: '5 Creek Road' })))).toEqual(['delivery_address'])
  })
  it('keeps what was written when the customer is chosen after, and not when it was for another', () => {
    expect(writtenFor(draft({ deliveryAddress: 'The Procurement Manager\n12 Allen Avenue' }), 'Okoro & Sons')).toEqual({ deliveryAddress: 'The Procurement Manager\nOkoro & Sons\n12 Allen Avenue' })
    expect(writtenFor(draft({ customerId: 'cus_2', deliveryAddress }), 'Okoro & Sons')).toEqual({ deliveryAddress: '' })
  })
})
