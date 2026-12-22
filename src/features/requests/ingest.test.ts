/**
 * The decisions the app makes instead of asking (22 Dec 2026).
 *
 * Every branch here is a question that was NOT put to somebody, so each test
 * is really the same assertion: this is decided, not demanded.
 */

import { describe, expect, it } from 'vitest'

import { planIngest, likelyNames, matchCustomer } from './ingest'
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

describe('What a landed picture decides for itself', () => {
  it('reads the fields and creates, asking nothing', () => {
    const plan = planIngest({ landed: { text: RFQ }, requests: [], customers: [] })
    expect(plan.kind).toBe('create')
    if (plan.kind !== 'create') return
    expect(plan.reading.buyerReference).toBe('T-4471')
    expect(plan.reading.deadlineAt).toBe('2026-12-24')
    expect(plan.reading.lineItems).toHaveLength(1)
    // THE POINT: nothing to answer.
    expect(plan.askWho).toEqual([])
  })

  it('matches the buyer to a contact already stored', () => {
    const plan = planIngest({
      landed: { text: RFQ },
      requests: [],
      customers: [customer('cu_1', 'Okoro & Sons')],
    })
    expect(plan.kind === 'create' && plan.customerId).toBe('cu_1')
  })

  it('keeps a buyer it has never met without asking about it', () => {
    const plan = planIngest({
      landed: { text: RFQ },
      requests: [],
      customers: [customer('cu_1', 'Someone Else Ltd')],
    })
    // A new name is not a question. It is written down and offered as a new
    // contact later, when a quotation is about to carry it.
    expect(plan.kind === 'create' && plan.customerId).toBeUndefined()
    expect(plan.kind === 'create' && plan.askWho).toEqual([])
  })

  it('asks once, and only when nothing names anybody', () => {
    const plan = planIngest({
      landed: { text: 'Tender no. T-99\nHobart Machine Works\n1. ABC-123 Widget 4 pcs' },
      requests: [],
      customers: [customer('cu_1', 'Adeyemi Hardware')],
    })
    expect(plan.kind).toBe('create')
    if (plan.kind !== 'create') return
    const names = plan.askWho.map((option) => option.name)
    // Lifted off the image first, then the contacts already there.
    expect(names).toContain('Hobart Machine Works')
    expect(names).toContain('Adeyemi Hardware')
    expect(plan.askWho.every((option) => option.name.trim() !== '')).toBe(true)
  })

  it('refuses a picture it already has, by name', () => {
    const plan = planIngest({
      landed: { text: RFQ },
      fingerprint: 'abc',
      requests: [existing()],
      customers: [],
    })
    expect(plan.kind === 'same_image' && plan.request.number).toBe('REQ-0012')
  })

  it('asks about a repeated reference rather than doubling it', () => {
    const plan = planIngest({
      landed: { text: RFQ },
      fingerprint: 'zzz',
      requests: [existing({ buyerReference: 'T-4471' })],
      customers: [],
    })
    expect(plan.kind === 'same_reference' && plan.request.number).toBe('REQ-0012')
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
