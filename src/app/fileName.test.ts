import { describe, expect, it } from 'vitest'

import type { DocumentRecord, RequestRecord } from '../data/repositories'
import { defaultProfile } from '../domain/locale/profile'
import { fileNameOf } from './page'

const paper = (id: string, more: Partial<DocumentRecord> = {}): DocumentRecord =>
  ({ id, companyId: 'c', type: 'quotation', status: 'issued', currency: 'NGN', issuedReference: 'QUO-0001', frozenLabels: null, totalMinor: 0, lineItems: [], issueDate: '2026-12-31', ...more })
const asked = (quotationId: string, buyerReference: string): RequestRecord => ({ id: `r_${quotationId}`, quotationId, buyerReference, pages: [], lineItems: [] }) as unknown as RequestRecord
const named = (record: DocumentRecord, more: { documents?: DocumentRecord[]; requests?: RequestRecord[]; orders?: RequestRecord[] } = {}): string =>
  fileNameOf({ documents: [record], requests: [], orders: [], ...more }, record, defaultProfile())

describe('a PDF is called by the buyer’s own number (owner, 31 Dec 2026)', () => {
  it('has the number of the request it answers, draft or issued', () => {
    expect(named(paper('q'), { requests: [asked('q', 'RFQ 0042')] })).toBe('RFQ-0042-Quotation.pdf')
    expect(named(paper('q', { status: 'draft', issuedReference: null }), { requests: [asked('q', 'PR 77/12')] })).toBe('PR-77-12-Quotation.pdf')
  })
  it('has it from its own terms, and from what it was made from', () => {
    expect(named(paper('q', { terms: 'Your reference: PR 9' }))).toBe('PR-9-Quotation.pdf')
    const bill = paper('i', { type: 'invoice', issuedReference: 'INV-0001', convertedFromId: 'q' })
    expect(named(bill, { documents: [paper('q'), bill], requests: [asked('q', 'RFQ 0042')] })).toBe('RFQ-0042-Invoice.pdf')
    expect(named(bill, { documents: [paper('q'), bill], requests: [asked('q', 'RFQ 0042')], orders: [asked('i', 'PO 5')] })).toBe('PO-5-Invoice.pdf')
  })
  it('has ours where there is none', () => expect(named(paper('q'))).toBe('QUO-0001.pdf'))
})
