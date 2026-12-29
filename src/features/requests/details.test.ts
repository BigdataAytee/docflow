import { describe, expect, it } from 'vitest'

import { isCalled } from '../../domain/requests/title'
import type { RequestRecord } from '../../domain/requests/types'
import { agreed, toCall } from './details'

const request = {
  id: 'r', companyId: 'c', number: 'REQ-0001', receivedAt: '2026-12-01T09:00:00Z', changedAt: '2026-12-01T09:00:00Z', lineItems: [],
  pages: [{ id: 'p', text: '', addedAt: '2026-12-01T09:00:00Z', details: { state: 'offered', found: { buyerReference: 'RFQ-80600', lineItems: [{ description: 'FAN BELT' }] } } }],
} as unknown as RequestRecord

describe('Guard — using what was read off a picture', () => {
  it('takes its number as agreed only where it was in front of them', () => {
    const seen = { ...request, ...agreed(request, [], true) } as RequestRecord
    expect(isCalled(seen)).toBe(true)
    expect(toCall(seen)).toBeNull()

    // Quoted straight from the list: the lines are used, the number is asked about.
    const unseen = { ...request, ...agreed(request, [], false) } as RequestRecord
    expect(unseen.lineItems).toHaveLength(1)
    expect(isCalled(unseen)).toBe(false)
    expect(toCall(unseen)?.found).toContain('80600')
  })
})
