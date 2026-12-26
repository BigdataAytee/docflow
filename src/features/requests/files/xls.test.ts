// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { linesFrom } from '../rfq'
import { isOldOffice, xlsText } from './xls'

/** Saved by LibreOffice as Excel 97: 420 rows, so its words run over several records. */
const bytes = new Uint8Array(readFileSync('tools/browser/fixtures/enquiry.xls'))

describe('The words in an old Excel file', () => {
  it('reads every row, first to last, with its numbers', () => {
    const lines = (xlsText(bytes) ?? '').split('\n')
    expect(lines).toHaveLength(422)
    expect(lines[0]).toBe('Item │ Part number │ Description │ Quantity │ Note')
    expect(lines[1]).toBe('1 │ KX-70000 │ Bearing housing type 0 for line 0 │ 1.5 │ Größe ₦')
    for (let n = 1; n < 420; n += 1) {
      expect(lines[n + 1]).toContain(`${n + 1} │ KX-${70_000 + n} │ Bearing housing type ${n} for line ${n * 7} │ ${(n % 9) + 1.5}`)
    }
  })

  it('is four hundred and twenty lines to quote, with nothing typed', () => {
    const read = linesFrom(xlsText(bytes) ?? '')
    expect(read).toHaveLength(420)
    expect(read[419]).toEqual({ description: 'Bearing housing type 419 for line 2933', quantityMilli: 6500, itemNumber: 'KX-70419' })
  })

  it('takes what a formula came to, in numbers and in words', () => {
    /*
     * LibreOffice leaves words to be worked out on opening; Excel writes them
     * in a record of their own, after a formula that says "words". So the last
     * formula is made to say so, and the record after it to be those words.
     */
    const said = bytes.slice()
    const view = new DataView(said.buffer)
    let last = said.length - 8
    while (last > 0 && !(said[last] === 6 && view.getUint32(last + 4, true) === (4 << 16) + 421)) last -= 1
    view.setUint16(last + 4 + 12, 0xffff, true)
    const next = last + 4 + view.getUint16(last + 2, true)
    view.setUint16(next, 0x0207, true)
    said.set([13, 0, 0, ...new TextEncoder().encode('Ikorodu depot')], next + 4)
    expect(xlsText(said)?.split('\n').at(-1)).toBe(' │  │ Total │ 2301 │ Ikorodu depot')
  })

  it('does not take a damaged one for a whole one', () => {
    expect(isOldOffice(bytes)).toBe(true)
    expect(() => xlsText(bytes.subarray(0, 3_000))).toThrow()
  })
})
