/**
 * The decisions the app makes instead of asking (22 Dec 2026).
 *
 * Every branch here is a question that was NOT put to somebody, so each test
 * is really the same assertion: this is decided, not demanded.
 */

import { describe, expect, it } from 'vitest'

import { likelyNames, matchCustomer, withPage } from './ingest'
import { titleOf } from '../../domain/requests/title'
import { toCall } from './details'
import { readRfq } from './rfq'
import type { Customer } from '../../data/repositories'
import type { RequestRecord } from '../../domain/requests/types'

const customer = (id: string, name: string): Customer => ({
  id,
  companyId: 'co_1',
  kind: 'company',
  name,
  labels: [],
})

const RFQ = [
  'From: Procurement, Okoro & Sons',
  'Request for quotation',
  'Tender no. T-4471',
  'Submission deadline: 24 December 2026',
  '1. 32A66-10101  Hydraulic hose assembly     12 pcs',
].join('\n')

const existing = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'req_1',
  companyId: 'co_1',
  number: 'REQ-0012',
  receivedAt: '2026-12-20',
  changedAt: '2026-12-20T09:00:00.000Z',
  lineItems: [],
  pages: [{ id: 'pg_1', assetId: 'as_1', fingerprint: 'abc', text: '', addedAt: '2026-12-20' }],
  ...over,
})

describe('What the words on a page decide for themselves', () => {
  const read = (text: string, customers: Customer[] = [], held = existing()) =>
    withPage(held, [], readRfq(text), customers)

  it('fills the details in', () => {
    const found = read(RFQ)
    expect(found.buyerReference).toBe('T-4471')
    expect(found.deadlineAt).toBe('2026-12-24')
    expect(found.lineItems).toHaveLength(1)
  })

  it('matches the buyer to a contact already stored', () => {
    expect(read(RFQ, [customer('cu_1', 'Okoro & Sons')]).customerId).toBe('cu_1')
  })

  it('keeps a buyer it has never met, as a name', () => {
    const found = read(RFQ, [customer('cu_1', 'Someone Else Ltd')])
    expect(found.customerId).toBeUndefined()
    expect(found.buyerName).toContain('Okoro')
  })

  it('leaves a number that turns up later to be asked about, and not the answer to an older question', () => {
    const none = existing({ buyerReference: '', pages: [{ id: 'pg_1', text: '', called: true, addedAt: '2026-12-20' }] })
    const found = { ...none, ...read(RFQ, [], none) } as RequestRecord
    expect(titleOf(found)).toBe('REQ-0012')
    expect(toCall(found)?.found).toBe('T-4471')
    // One that has its name keeps it, whatever the next page says.
    const named = { ...none, buyerReference: 'PR 0099231' }
    expect(titleOf({ ...named, ...read(RFQ, [], named) } as RequestRecord)).toBe('PR 0099231')
  })

  /** The words can arrive after somebody has started typing. Theirs stands. */
  it('never writes over what a person put there', () => {
    const typed = existing({ buyerName: 'Ada', buyerReference: 'MINE-1', deadlineAt: '2027-01-01' })
    const found = { ...typed, ...read(RFQ, [customer('cu_1', 'Okoro & Sons')], typed) }
    expect(found).toMatchObject({ buyerName: 'Ada', buyerReference: 'MINE-1', deadlineAt: '2027-01-01' })
    expect(found.customerId).toBeUndefined()
  })
})

describe('The names offered when nobody is named', () => {
  it('skips labels, part rows and anything with a colon', () => {
    const options = likelyNames(
      ['Subject: RFQ', 'To: sales@x.test', 'Benin Fabrication Works', '2. P012717 6 pcs'].join('\n'),
      [],
    )
    expect(options.map((option) => option.name)).toEqual(['Benin Fabrication Works'])
  })

  it('never offers the same name twice', () => {
    const options = likelyNames('Benin Fabrication Works\nBenin Fabrication Works', [
      customer('cu_1', 'Benin Fabrication Works'),
    ])
    expect(options).toHaveLength(1)
  })
})

describe('Matching a buyer to a contact', () => {
  it('matches across a trailing Ltd', () => {
    expect(matchCustomer('Okoro & Sons Ltd', [customer('cu_1', 'Okoro & Sons')])?.id).toBe('cu_1')
  })

  it('does not match two short names that merely overlap', () => {
    expect(matchCustomer('Ade', [customer('cu_1', 'Ab')])).toBeUndefined()
  })
})

it('never offers what the paper is, or where it goes, as who sent it', () => {
  expect(likelyNames('Request for quotation\nDeliver to Apapa\nPurchase order\nBenin Fabrication Works', []).map(({ name }) => name)).toEqual(['Benin Fabrication Works'])
})
