import { describe, expect, it } from 'vitest'

import { rowText } from './files/sheet'
import { sheetIn } from './sheetRows'

const row = (...cells: (string | number)[]): string => rowText(cells.map((said, column) => ({ column, said })))
const HEADS = row('Line', 'Buying legal entity', 'Item number', 'Item description', 'Product name', 'Quantity', 'Unit', 'Unit price', 'Vendor account', 'Status', 'Requester')
const SHEET = [HEADS, row(1, 'ACME', 'A100', 'FILTER, FUEL; 90X200', 'FILTER', 50, 'Each', 0, '', 'In review', 'Ada'), row(2, 'ACME', 'A200', 'FILTER, OIL', 'FILTER', 4, 'Each', 0, '', 'In review', 'Ada')].join('\n')

describe('a spreadsheet, as the table it is', () => {
  it('has its headings, every row, and no column with nothing in it', () => {
    const [table] = sheetIn(SHEET)?.tables ?? []
    expect(table?.heads).toEqual(['Line', 'Buying legal entity', 'Item number', 'Item description', 'Product name', 'Quantity', 'Unit', 'Unit price', 'Status', 'Requester'])
    expect(table?.rows).toHaveLength(2)
    expect(table?.main.map((column) => table.heads?.[column])).toEqual(['Line', 'Item number', 'Item description', 'Quantity', 'Unit'])
    expect(table?.main.map((column) => table.rows[0]?.[column]?.text)).toEqual(['1', 'A100', 'FILTER, FUEL; 90X200', '50', 'Each'])
  })
  it('shows its price at once where there is one', () => {
    const [table] = sheetIn(SHEET.replace('Each │ 0', 'Each │ 900'))?.tables ?? []
    expect(table?.main.map((column) => table.heads?.[column])).toContain('Unit price')
  })
  it('knows where each cell is in the page, so that it can be lit', () => {
    const found = sheetIn(SHEET)
    for (const cell of found?.tables[0]?.rows.flat() ?? []) expect(SHEET.slice(cell.at, cell.at + cell.text.length)).toBe(cell.text)
  })
  it('keeps what stands over the headings, and what is beside the table', () => {
    const found = sheetIn(`Dear partner\n${row('PR No', '0071')}\n${SHEET}\nThank you`)
    expect([found?.before, found?.after, found?.tables.length]).toEqual(['Dear partner', 'Thank you', 2])
    expect(found?.tables[0]).toMatchObject({ heads: null, rows: [[{ text: 'PR No' }, { text: '0071' }]] })
    expect(found?.tables[1]?.rows).toHaveLength(2)
  })
  it('shows every column where its headings do not say what they are', () => {
    const [table] = sheetIn([row('Name', 'Town'), row('Ada', 'Lagos')].join('\n'))?.tables ?? []
    expect(table).toMatchObject({ heads: ['Name', 'Town'], main: [0, 1] })
    expect(sheetIn([row('5', '6'), row('7', '8')].join('\n'))?.tables[0]).toMatchObject({ heads: null, main: [0, 1] })
  })
  it('makes no table of a letter', () => expect(sheetIn('Dear sir | madam\nkindly quote')).toBeNull())
})
