import { describe, expect, it } from 'vitest'

import { alreadyOnRequest, duplicateVerdict, sameReference } from './duplicates'
import { fingerprintOf } from './fingerprint'
import type { RequestRecord } from './types'

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQg='
const OTHER = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgo='

const requestWith = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'req_1',
  companyId: 'co_1',
  number: 'REQ-0012',
  receivedAt: '2026-12-01',
  changedAt: '2026-12-01',
  lineItems: [],
  pages: [],
  ...over,
})

const pageWith = (fingerprint?: string) => ({
  id: 'pg_1',
  assetId: 'as_1',
  text: 'RFQ 080743',
  addedAt: '2026-12-01',
  ...(fingerprint === undefined ? {} : { fingerprint }),
})

describe('The same screenshot, added twice (§I, the owner 22 Dec 2026)', () => {
  it('names the request that already holds these bytes', async () => {
    const print = await fingerprintOf(JPEG)
    expect(print).not.toBeNull()
    const held = requestWith({ pages: [pageWith(print ?? undefined)] })

    const verdict = duplicateVerdict({ fingerprint: print ?? undefined }, [held])

    expect(verdict.kind).toBe('same_image')
    expect(verdict.kind === 'same_image' && verdict.request.number).toBe('REQ-0012')
  })

  it('lets a different picture through', async () => {
    const held = requestWith({ pages: [pageWith((await fingerprintOf(JPEG)) ?? undefined)] })
    const incoming = (await fingerprintOf(OTHER)) ?? undefined

    expect(duplicateVerdict({ fingerprint: incoming }, [held]).kind).toBe('new')
  })

  it('never calls a page a duplicate when it could not be fingerprinted', () => {
    // A page with no fingerprint is the one case where the app does not know.
    // Refusing it would cost somebody their enquiry over a hash that failed.
    const held = requestWith({ pages: [pageWith(undefined)] })
    expect(duplicateVerdict({ fingerprint: undefined }, [held]).kind).toBe('new')
    expect(alreadyOnRequest(held, undefined)).toBe(false)
  })

  it('answers for one request too, which is where the second copy is added', async () => {
    const print = (await fingerprintOf(JPEG)) ?? undefined
    const held = requestWith({ pages: [pageWith(print)] })
    expect(alreadyOnRequest(held, print)).toBe(true)
    expect(alreadyOnRequest(held, (await fingerprintOf(OTHER)) ?? undefined)).toBe(false)
  })
})

describe('The same RFQ, arriving again (the buyer’s own reference)', () => {
  it('asks rather than refusing, and names the request', () => {
    const held = requestWith({ buyerReference: '080743' })

    const verdict = duplicateVerdict({ buyerReference: '080743' }, [held])

    expect(verdict.kind).toBe('same_reference')
    expect(verdict.kind === 'same_reference' && verdict.request.id).toBe('req_1')
  })

  it('ignores case and surrounding space, because a forward adds both', () => {
    const held = requestWith({ buyerReference: 'P012717' })
    expect(duplicateVerdict({ buyerReference: '  p012717 ' }, [held]).kind).toBe('same_reference')
  })

  it('says new when nothing carries that reference', () => {
    const held = requestWith({ buyerReference: '080743' })
    expect(duplicateVerdict({ buyerReference: 'P012717' }, [held]).kind).toBe('new')
  })

  it('treats a blank reference as no reference at all', () => {
    const held = requestWith({ buyerReference: '080743' })
    expect(duplicateVerdict({ buyerReference: '   ' }, [held]).kind).toBe('new')
  })

  it('gives the certain answer when both match', async () => {
    // Identical bytes AND a known reference: the bytes are a fact and the
    // reference is a likelihood, so the fact is what the owner is told.
    const print = (await fingerprintOf(JPEG)) ?? undefined
    const held = requestWith({ buyerReference: '080743', pages: [pageWith(print)] })

    expect(duplicateVerdict({ fingerprint: print, buyerReference: '080743' }, [held]).kind).toBe(
      'same_image',
    )
  })
})

describe('One number, written two ways', () => {
  it('is the same with its word or without, and a PR is not an RFQ', () => {
    expect(sameReference('080743', 'RFQ No. 080743')).toBe(true)
    expect(sameReference('rfq-080743', 'RFQ 080743')).toBe(true)
    expect(sameReference('RFQ 080743', 'PR 080743')).toBe(false)
    expect(sameReference('RFQ 080743', 'RFQ 080744')).toBe(false)
  })
})
