import { describe, expect, it } from 'vitest'

import { called, isCalled, notCalled, titleOf } from './title'
import type { RequestRecord } from './types'

const held: RequestRecord = {
  id: 'r', companyId: 'c', number: 'REQ-0004', receivedAt: '2026-12-29', changedAt: '2026-12-29T09:00:00Z', lineItems: [],
  pages: [{ id: 'p1', text: '', addedAt: '2026-12-29T09:00:00Z' }, { id: 'p2', text: '', addedAt: '2026-12-29T09:00:00Z' }],
}

describe('What a request is called', () => {
  it('is its own number until somebody has said the buyer’s is right', () => {
    expect(titleOf(held)).toBe('REQ-0004')
    expect(titleOf({ ...held, buyerReference: '0007123' })).toBe('REQ-0004')
    expect(titleOf({ ...held, ...called(held, ' RFQ 0007123 ') } as RequestRecord)).toBe('RFQ 0007123')
  })

  it('takes "it has none" for an answer', () => {
    const none = { ...held, ...called(held, '') } as RequestRecord
    expect(isCalled(none)).toBe(true)
    expect(titleOf(none)).toBe('REQ-0004')
    expect(isCalled({ pages: notCalled(none.pages) })).toBe(false)
  })
})
