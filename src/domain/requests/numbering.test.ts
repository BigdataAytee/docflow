import { describe, expect, it } from 'vitest'

import { mintRequestNumber, nextRequestNumber, requestSequence } from './numbering'

describe('Request numbering (§M machinery, internal series)', () => {
  it('starts at one', () => {
    expect(nextRequestNumber([])).toBe('REQ-0001')
  })

  it('goes one past the highest, not one past the count', () => {
    // The count says three, so a count-based number would hand out REQ-0004 —
    // which REQ-0004 already holds. This is the bug the document series had.
    const existing = [{ number: 'REQ-0001' }, { number: 'REQ-0004' }, { number: 'REQ-0002' }]
    expect(nextRequestNumber(existing)).toBe('REQ-0005')
  })

  it('never reuses the number of a request that was deleted', () => {
    // REQ-0002 and REQ-0003 are gone. Their numbers do not come back: somebody
    // may have written REQ-0003 on a quotation they sent.
    expect(nextRequestNumber([{ number: 'REQ-0001' }, { number: 'REQ-0004' }])).toBe('REQ-0005')
  })

  it('pads to four digits and keeps going past them', () => {
    expect(nextRequestNumber([{ number: 'REQ-0009' }])).toBe('REQ-0010')
    expect(nextRequestNumber([{ number: 'REQ-9999' }])).toBe('REQ-10000')
  })

  it('reads its own sequence back, and refuses anything else', () => {
    expect(requestSequence('REQ-0012')).toBe(12)
    expect(requestSequence('  REQ-0012  ')).toBe(12)
    expect(requestSequence('INV-0012')).toBeNull()
    expect(requestSequence('REQ-0012-K3')).toBeNull()
  })
})

describe('The high-water mark, because a request can be DELETED', () => {
  it('does not walk back into the number of a deleted request', () => {
    // REQ-0002 was deleted, so "one past the highest present" says REQ-0002 —
    // a number somebody may have written on a quotation they sent.
    const minted = mintRequestNumber({ minted: 2, existing: [{ number: 'REQ-0001' }] })
    expect(minted.number).toBe('REQ-0003')
    expect(minted.minted).toBe(3)
  })

  it('steps over a number that arrived from another device', () => {
    // This phone has minted two; a synced row carries REQ-0014. Minting from
    // the mark alone would make a second REQ-0003 beside somebody's REQ-0014.
    expect(
      mintRequestNumber({ minted: 2, existing: [{ number: 'REQ-0014' }] }).number,
    ).toBe('REQ-0015')
  })

  it('starts at one with nothing minted and nothing present', () => {
    expect(mintRequestNumber({ minted: 0, existing: [] })).toEqual({
      number: 'REQ-0001',
      minted: 1,
    })
  })
})
