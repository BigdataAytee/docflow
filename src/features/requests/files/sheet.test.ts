import { describe, expect, it } from 'vitest'

import { linesFrom } from '../rfq'
import { cellsOf, rowText } from './sheet'

describe('A row of a sheet, as text', () => {
  it('keeps a bar inside a cell from splitting it, and an empty cell in its place', () => {
    const row = rowText([{ column: 0, said: 'BOLT │ NUT' }, { column: 2, said: 4 }])
    expect(cellsOf(row)).toEqual(['BOLT | NUT', '', '4'])
  })

  it('writes a sum as a person would', () => {
    expect(rowText([{ column: 0, said: 0.1 + 0.2 }])).toBe('0.3')
  })

  it('takes nothing from a table that never says how many', () => {
    const table = [['Description', 'Price'], ['STARTER', '45000']].map((row) => rowText(row.map((said, column) => ({ column, said }))))
    expect(linesFrom(table.join('\n'))).toEqual([])
    const wanted = [['Qty', 'Price'], ['4', '45000']].map((row) => rowText(row.map((said, column) => ({ column, said }))))
    expect(linesFrom(wanted.join('\n'))).toEqual([])
  })
})
