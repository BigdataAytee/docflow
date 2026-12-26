// @vitest-environment node
// jsdom has no `Blob.stream`, which every browser and Node have.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { linesFrom } from '../rfq'
import { officeText, wordsIn } from './office'

/** A zip with nothing packed, which is all a workbook has to be. */
function zip(parts: Readonly<Record<string, string>>): Uint8Array {
  const local: number[] = []
  const list: number[] = []
  const two = (n: number): number[] => [n & 255, (n >> 8) & 255]
  const four = (n: number): number[] => [...two(n & 0xffff), ...two(n >>> 16)]
  for (const [name, text] of Object.entries(parts)) {
    const [title, body] = [name, text].map((each) => [...new TextEncoder().encode(each)]) as [number[], number[]]
    const about = [...two(0), ...two(0), ...four(0), ...four(0), ...four(body.length), ...four(body.length), ...two(title.length), ...two(0)]
    list.push(...four(0x02014b50), ...two(0), ...two(0), ...about, ...two(0), ...two(0), ...two(0), ...four(0), ...four(local.length), ...title)
    local.push(...four(0x04034b50), ...two(0), ...about, ...title, ...body)
  }
  const many = Object.keys(parts).length
  return new Uint8Array([...local, ...list, ...four(0x06054b50), ...four(0), ...two(many), ...two(many), ...four(list.length), ...four(local.length), ...two(0)])
}

/** Out of a buyer's own system: words in a list apart, most columns empty, prices beside the quantity. */
const BUYER = zip({
  'xl/sharedStrings.xml':
    '<sst><si><t>Line</t></si><si><t>Entity</t></si><si><t>Item number</t></si><si><t>Item description</t></si><si><t>Quantity</t></si><si><t>Unit</t></si><si><t>Unit price</t></si><si><t>Stock on-hand</t></si><si/><si><t>P00771</t></si><si><r><t>FILTER, </t></r><r><t>OIL; 90X12 MM</t></r></si><si><t>Each</t></si></sst>',
  'xl/worksheets/sheet1.xml':
    '<worksheet><sheetData><row r="1">' +
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((column, at) => `<c r="${column}1" t="s"><v>${at}</v></c>`).join('') +
    '</row><row><c r="A2" s="1"><v>1</v></c><c r="B2"/><c r="C2" t="s"><v>9</v></c><c r="D2" t="s"><v>10</v></c><c r="E2"><v>25</v></c><c r="F2" t="s"><v>11</v></c><c r="G2"><v>17871.880000000001</v></c><c r="H2"><f>1-1</f><v>0</v></c></row>' +
    '<row r="3"><c r="D3" t="inlineStr"><is><t>GASKET</t></is></c><c r="G3"><v>900</v></c></row></sheetData></worksheet>',
})

const file = (name: string) => new Uint8Array(readFileSync(`tools/browser/fixtures/${name}`))

describe('The words in an office file', () => {
  it('joins a word split across two runs, and undoes the escapes', async () => {
    expect(await officeText(file('enquiry.docx'))).toBe('Please quote for\nGearbox 77-A41 & seals')
  })

  it('has a sheet’s words and its numbers together, and not the pointers between them', async () => {
    expect(await officeText(file('enquiry.xlsx'))).toBe('Impeller housing │ 880215')
  })

  it('keeps every figure under its own heading', async () => {
    expect((await officeText(BUYER))?.split('\n')).toEqual([
      'Line │ Entity │ Item number │ Item description │ Quantity │ Unit │ Unit price │ Stock on-hand',
      '1 │  │ P00771 │ FILTER, OIL; 90X12 MM │ 25 │ Each │ 17871.88 │ 0',
      ' │  │  │ GASKET │  │  │ 900',
    ])
  })

  it('is a line with its number and how many, never a price for one', async () => {
    // The gasket has no quantity: it is left for a person, not given the figure beside it.
    expect(linesFrom((await officeText(BUYER)) ?? '')).toEqual([{ description: 'FILTER, OIL; 90X12 MM', quantityMilli: 25_000, itemNumber: 'P00771', unit: 'each' }])
  })

  it('takes nothing from a sheet that does not say what its figures are', () => {
    expect(linesFrom('Order number │ 24265743\n1 │ PUMP │ 40')).toEqual([])
  })

  it('is null for a zip that is something else, or cut short', async () => {
    expect(await officeText(file('enquiry.docx').subarray(0, 200))).toBeNull()
    expect(await officeText(new Uint8Array([0x50, 0x4b, 3, 4]))).toBeNull()
  })

  it('reads a page of HTML without its scripts', () => {
    expect(wordsIn('<p>Two&nbsp;pumps</p><script>var secret = 1</script><p>Agbara</p>')).toBe('Two pumps\nAgbara')
  })
})
