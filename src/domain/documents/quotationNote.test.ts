import { describe, expect, it } from 'vitest'

import { QUOTATION_NOTE, quotationNote, saysTax, startsWith } from './quotationNote'
import { linesIn, mentions, withLine } from './terms'

const theirs = { letterhead: 'sikky' } as const
const other = {}

describe('the note every quotation starts with (owner, 31 Dec 2026)', () => {
  it('is there on their own paper, on a quotation and on nothing else, with VAT said and not added', () => {
    expect(startsWith({ ...theirs, taxRatePpm: 75_000 }, 'quotation')).toEqual({ terms: QUOTATION_NOTE, taxRatePpm: 0 })
    for (const type of ['invoice', 'receipt', 'waybill']) expect(startsWith({ ...theirs, taxRatePpm: 75_000 }, type)).toEqual({})
  })
  it('is nobody else’s until they write one', () => {
    expect(startsWith({ ...other, taxRatePpm: 75_000 }, 'quotation')).toEqual({})
    expect(startsWith({ numberingPrefixes: { quotationNote: 'Valid: 7 days' }, taxRatePpm: 75_000 }, 'quotation')).toEqual({ terms: 'Valid: 7 days' })
  })
  it('stays changed, and stays gone', () => {
    expect(quotationNote({ ...theirs, numberingPrefixes: { quotationNote: 'Ours' } })).toBe('Ours')
    expect(quotationNote({ ...theirs, numberingPrefixes: { quotationNote: '' } })).toBe('')
    expect(saysTax({ ...theirs, numberingPrefixes: { quotationNote: '' } })).toBe(false)
  })
  it('knows a line about VAT from one about payment', () => {
    expect(mentions('Payment terms: 70% in advance plus VAT', 'tax')).toBe(false)
    expect(withLine(linesIn('Payment terms: 70% plus VAT\nPlease add 7.5% VAT'), 'VAT: Not included')).toEqual(['Payment terms: 70% plus VAT', 'VAT: Not included'])
  })
})
