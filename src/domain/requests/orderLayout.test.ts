/** An order printed the way big buyers' systems print them: a minus on the tax withheld, and the words drawn in any order. */
import { describe, expect, it } from 'vitest'

import { addressOn, buyerOn } from './orderAddress'
import { firstOf, readOrder } from './orderLayout'
import { pricedOn, statedTotal } from './orderMoney'
import type { PageWord } from './types'

/** Text, x and y in points on A4, as the paper has them. */
const PAPER: readonly (readonly [text: string, x: number, y: number])[] = [
  ['PURCHASE ORDER', 230, 60],
  ['Kano Feed Mills Company Limited', 150, 140], ['NGA', 150, 153], ['Tel:', 152, 213],
  ['PO Number', 340, 132], ['PO00004321', 436, 133], ['PO Date', 340, 154], ['22-12-2026', 436, 155], ['Payment Terms', 340, 276], ['60 Days', 436, 276],
  ['ORIGINATOR', 340, 299], ['Musa.Ade', 436, 297], ['BUSINESS UNIT', 340, 320], ['AAAF', 436, 319], ['DEPARTMENT', 340, 341], ['AAAFPFPO', 436, 341],
  ['Supplier', 40, 232], ['SIKKY VENTURES LTD', 40, 251], ['9 CREEK STREET APAPA', 40, 267], ['APAPA Lagos', 40, 279], ['NGA', 40, 290],
  ['Delivery Address:', 40, 302], ['19, MADE UP HIGHWAY', 40, 323], ['CALABAR', 40, 333], ['Calabar CrossRiver', 40, 343], ['NGA', 40, 353],
  ['ITEM NUMBER', 40, 412], ['DESCRIPTION', 107, 412], ['QUANTITY', 276, 412], ['UNIT', 324, 412], ['UNIT PRICE', 390, 412], ['VALUE', 480, 412],
  ['208999', 40, 431], ['VALVE;TYPE TRANSMISSION', 107, 431], ['1.00', 304, 431], ['Each', 324, 431], ['3,000,000.00', 390, 431], ['3,000,000.00', 462, 431],
  ['CONTROL,APPLICATION', 107, 443], ['FORKLIFT,PART NUMBER 77A10-', 107, 455], ['20301', 107, 466],
  ['Quotation reference number', 107, 499], ['RFQ0009999', 256, 499],
  ['TOTAL VALUE', 386, 518], ['3,000,000.00', 462, 518], ['DISCOUNT', 398, 541], ['0.00', 494, 541], ['VAT', 424, 561], ['225,000.00', 469, 561],
  ['Goods to be delivered to be accompanied by waybill', 107, 581], ['WHT', 422, 581], ['-60,000.00', 468, 581], ['MISC CHARGES', 379, 600], ['0.00', 494, 600],
  ['GRAND TOTAL: NGN', 353, 620], ['3,165,000.00', 458, 620],
  ['Invoices to be addressed to the Accountant, Example Mills of Nigeria', 40, 641], ['THIS PO IS VALID UPTO THE AMOUNT OF', 40, 663], ['3,165,000.00', 233, 665],
]
type Piece = (typeof PAPER)[number]
/** The page as a PDF gives it, drawn in this order. */
function page(pieces: readonly Piece[]) {
  let text = ''
  let was: number | undefined
  const words: PageWord[] = []
  for (const [said, x, y] of pieces) {
    if (was !== undefined) text += Math.abs(y - was) > 4 ? '\n' : ' '
    for (const { 0: word, index } of said.matchAll(/\S+/g)) words.push([text.length + index, text.length + index + word.length, (x + index * 5) / 595, (y - 8) / 842, (word.length * 5) / 595, 9.6 / 842])
    text += said
    was = y
  }
  return { pages: [{ id: 'p', text, words, order: {}, addedAt: '' }] }
}
const isFigure = ([said]: Piece): boolean => /^-?[\d,.]+$/.test(said)
const DRAWN: [string, readonly Piece[]][] = [
  ['row by row', PAPER],
  ['from the top down, left and right mixed', [...PAPER].sort((a, b) => a[2] - b[2])],
  ['every word first and every figure after', [...PAPER.filter((piece) => !isFigure(piece)), ...PAPER.filter(isFigure)]],
  ['column by column', [...PAPER].sort((a, b) => a[1] - b[1])],
  ['backwards', [...PAPER].reverse()],
]

describe.each(DRAWN)('an order drawn %s', (_how, pieces) => {
  const read = readOrder(page(pieces))
  it('comes to its own total, with its VAT and what is withheld, and no line for a charge of nothing', () => {
    expect(firstOf(read, (words) => statedTotal(words, 'NGN'))).toBe(316_500_000)
    const priced = firstOf(read, (words) => pricedOn(words, 'NGN'))
    expect(priced?.terms).toEqual({ discountRatePpm: 0, taxRatePpm: 75_000, whtRatePpm: 20_000, extras: [], totalMinor: 316_500_000 })
    expect(priced?.lines).toMatchObject([{ quantityMilli: 1000, unitPriceMinor: 300_000_000 }])
  })
  it('says who ordered and where, and neither is ours', () => {
    expect(buyerOn(read.columns ?? '', 'Sikky Venture Limited')).toBe('Kano Feed Mills Company Limited')
    expect(addressOn(read.columns ?? '', 'Kano Feed Mills Company Limited', 'Sikky Venture Limited')).toBe('19, MADE UP HIGHWAY, Calabar CrossRiver')
  })
})

it('a charge that is not nothing is on it', () => {
  const other: Record<string, string> = { '-60,000.00': '-60,100.00', '3,165,000.00': '3,169,900.00' }
  const read = readOrder(page(PAPER.map(([said, x, y]): Piece => [y === 600 && said === '0.00' ? '5,000.00' : (other[said] ?? said), x, y])))
  expect(firstOf(read, (words) => pricedOn(words, 'NGN'))?.terms).toMatchObject({ extras: [{ label: 'MISC CHARGES', minor: 500_000, taxable: false }], totalMinor: 316_990_000 })
})
it('says nobody where two could be it, or where it does not know who we are', () => {
  expect(buyerOn('Kano Feeds Ltd\nJos Mills Ltd', 'Sikky Ventures')).toBeUndefined()
  expect(buyerOn('Kano Feeds Ltd', undefined)).toBeUndefined()
})
