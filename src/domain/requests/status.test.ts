import { describe, expect, it } from 'vitest'

import { quotedAt, statusOf, untreatedCount, urgencyOf } from './status'
import type { RequestRecord } from './types'

const requestWith = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'req_1',
  companyId: 'co_1',
  number: 'REQ-0001',
  receivedAt: '2026-12-01',
  changedAt: '2026-12-01',
  lineItems: [],
  pages: [],
  ...over,
})

describe('Quoted is a fact about a quotation, never a toggle', () => {
  it('is not quoted while nothing answers it', () => {
    expect(statusOf(requestWith(), [])).toBe('not_quoted')
  })

  it('is quoted once a quotation made from it exists', () => {
    const request = requestWith({ quotationId: 'doc_9' })
    expect(statusOf(request, [{ id: 'doc_9', status: 'issued' }])).toBe('quoted')
  })

  it('counts a DRAFT quotation as answered', () => {
    // Somebody part-way through answering. Telling them it is unanswered sends
    // them to start it a second time.
    expect(statusOf(requestWith({ quotationId: 'doc_9' }), [{ id: 'doc_9', status: 'draft' }])).toBe(
      'quoted',
    )
  })

  it('goes back to waiting when that quotation is cancelled', () => {
    // The customer whose only answer was voided is still waiting, so the
    // request is too — and the date goes with it.
    const request = requestWith({ quotationId: 'doc_9' })
    const voided = [{ id: 'doc_9', status: 'void', issuedAt: '2026-12-10' }]

    expect(statusOf(request, voided)).toBe('not_quoted')
    expect(quotedAt(request, voided)).toBeUndefined()
  })

  it('goes back to waiting when that quotation is deleted outright', () => {
    expect(statusOf(requestWith({ quotationId: 'doc_9' }), [])).toBe('not_quoted')
  })

  it('reads the date off the quotation, so the two cannot disagree', () => {
    const request = requestWith({ quotationId: 'doc_9' })
    expect(quotedAt(request, [{ id: 'doc_9', status: 'issued', issuedAt: '2026-12-10' }])).toBe(
      '2026-12-10',
    )
    // A draft has no issued date; the day it was started is what there is.
    expect(quotedAt(request, [{ id: 'doc_9', status: 'draft', issueDate: '2026-12-09' }])).toBe(
      '2026-12-09',
    )
  })
})

describe('The badge counts what nobody has answered', () => {
  it('matches the number of unanswered requests', () => {
    const requests = [
      requestWith({ id: 'a', number: 'REQ-0001' }),
      requestWith({ id: 'b', number: 'REQ-0002', quotationId: 'doc_1' }),
      requestWith({ id: 'c', number: 'REQ-0003', quotationId: 'doc_2' }),
    ]
    const quotations = [
      { id: 'doc_1', status: 'issued' },
      // Cancelled: 'c' is waiting again, so the badge says two.
      { id: 'doc_2', status: 'void' },
    ]

    expect(untreatedCount(requests, quotations)).toBe(2)
  })

  it('is zero with nothing in the inbox', () => {
    expect(untreatedCount([], [])).toBe(0)
  })
})

describe('A deadline that is close, or gone (§V)', () => {
  it('says nothing when there is no deadline', () => {
    expect(urgencyOf(requestWith(), '2026-12-22')).toBe('none')
  })

  it('marks the day itself and the two days before it', () => {
    expect(urgencyOf(requestWith({ deadlineAt: '2026-12-22' }), '2026-12-22')).toBe('soon')
    expect(urgencyOf(requestWith({ deadlineAt: '2026-12-24' }), '2026-12-22')).toBe('soon')
    expect(urgencyOf(requestWith({ deadlineAt: '2026-12-25' }), '2026-12-22')).toBe('none')
  })

  it('marks a deadline that has passed', () => {
    expect(urgencyOf(requestWith({ deadlineAt: '2026-12-21' }), '2026-12-22')).toBe('passed')
  })

  it('ignores a deadline it cannot read rather than calling it urgent', () => {
    expect(urgencyOf(requestWith({ deadlineAt: 'sometime' }), '2026-12-22')).toBe('none')
  })
})
