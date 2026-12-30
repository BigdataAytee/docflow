/** WHAT A PURCHASE ORDER COMES TO: only ever the order's own total, to the kobo, or nothing. */
import { describe, expect, it } from 'vitest'

import { computeTotals } from '../money/totals'
import { addressOn } from './orderAddress'
import { extraLines, pricedOn, statedTotal, termsOn } from './orderMoney'

const HEAD = 'KANO FEEDS LIMITED\n4 Mill Road, Bompai Industrial Estate, Kano\nTel: 08030000000\nPURCHASE ORDER\nPO No: 4500012345\nDate: 22/12/2026\nVendor: Sola Ventures, 9 Creek Road, Apapa\n'
const ROW = '1 77A10-20301 TRANSMISSION CONTROL VALVE 1 PC 3,000,000.00 3,000,000.00\n'
const G = 300_000_000

describe('what is put on it', () => {
  it.each([
    ['a row each', `${HEAD}${ROW}Sub Total 3,000,000.00\nVAT 7.5% 225,000.00\nWithholding Tax 2% (60,000.00)\nTotal 3,165,000.00`],
    ['amounts with no rates', `${HEAD}${ROW}Subtotal: NGN 3,000,000.00\nVAT: NGN 225,000.00\nLess WHT: NGN 60,000.00\nGrand Total: NGN3,165,000.00`],
    ['rates with no amounts', `${HEAD}${ROW}V.A.T @ 7.5%\nW.H.T @ 2%\nNet payable ₦3,165,000.00`],
    ['words in one column and figures in another', `${HEAD}${ROW}Total Amount\nVAT\nWHT\nGrand Total\n3,000,000.00\n225,000.00\n60,000.00\n3,165,000.00`],
    ['every total on the way', `${HEAD}${ROW}Total 3,000,000.00\nVAT 7.5% 225,000.00\nTotal incl. VAT 3,225,000.00\nWHT 2% 60,000.00\nNet Payable 3,165,000.00`],
  ])('is read from %s', (_how, words) => {
    expect(termsOn(words, G, 'NGN')).toEqual({ discountRatePpm: 0, taxRatePpm: 75_000, whtRatePpm: 20_000, extras: [], totalMinor: 316_500_000 })
    expect(pricedOn(words, 'NGN')?.lines).toMatchObject([{ itemNumber: '77A10-20301', description: 'TRANSMISSION CONTROL VALVE', quantityMilli: 1000, unitPriceMinor: G, unit: 'pc' }])
  })

  it('takes a discount and the carriage too, and the invoice comes to the same', () => {
    const words = '1 Pump 2 pcs 100,000.00 200,000.00\n2 Belt 5 1,000.00 5,000.00\nDiscount 10% 20,500.00\nVAT 7.5% 13,837.50\nTotal 198,337.50'
    expect(pricedOn(words, 'NGN')).toMatchObject({ lines: [{ description: 'Pump', quantityMilli: 2000 }, { description: 'Belt', quantityMilli: 5000 }], terms: { discountRatePpm: 100_000, taxRatePpm: 75_000, whtRatePpm: 0, totalMinor: 19_833_750 } })
    for (const [vat, total, taxable] of [['7,500.00', '117,500.00', false], ['8,250.00', '118,250.00', true]] as const) {
      const carried = `1 Pump 1 pc 100,000.00 100,000.00\nDelivery charge 10,000.00\nVAT 7.5% ${vat}\nTotal ${total}`
      const read = pricedOn(carried, 'NGN')
      expect(read?.terms.extras).toEqual([{ label: 'Delivery charge', minor: 1_000_000, taxable }])
      const lines = [{ id: 'a', description: 'Pump', quantityMilli: 1000, unitPriceMinor: 10_000_000, taxable: true }, ...extraLines(read?.terms ?? { discountRatePpm: 0, taxRatePpm: 0, whtRatePpm: 0, extras: [], totalMinor: 0 }, String)]
      expect(computeTotals({ type: 'invoice', currency: 'NGN', lines, taxRate: 75_000 }).payable.minor).toBe(statedTotal(carried, 'NGN'))
    }
  })

  it.each([
    ['a sum that does not add up', `${ROW}VAT 7.5% 225,000.00\nTotal 3,170,000.00`],
    ['a charge nobody can name', `${ROW}VAT 7.5% 225,000.00\nLevy 11,000.00\nTotal 3,236,000.00`],
    ['a figure that was misread', `${ROW}VAT 7.5% 226,000.00\nTotal 3,226,500.00`],
    ['other money', `${ROW.replaceAll('3,000,000', 'USD 3,000,000')}VAT 7.5% 225,000.00\nTotal USD 3,225,000.00`],
    ['no total at all', `${ROW}VAT 7.5%`],
  ])('says nothing from %s', (_what, words) => {
    expect(termsOn(words, G, 'NGN')).toBeNull()
    expect(pricedOn(words, 'NGN')).toBeNull()
  })
  it('still says what the order comes to, and is not taken in by a tax number or a note', () => {
    expect(statedTotal(`${ROW}Levy 11,000.00\nTotal 3,236,000.00`, 'NGN')).toBe(323_600_000)
    const words = `VAT Reg No: 0123456789\nTIN 01234567-0001\n${ROW}Total 3,000,000.00\nAll invoices are subject to 5% WHT at the time of payment`
    expect(termsOn(words, G, 'NGN')).toMatchObject({ taxRatePpm: 0, whtRatePpm: 0, totalMinor: G })
    expect(termsOn(words, 100, 'NGN')).toBeNull()
  })
  it('counts a page once that was read twice, by its words and by its picture', () => {
    const words = `${ROW}VAT 7.5% 225,000.00\nTotal 3,225,000.00`
    expect(pricedOn(`${words}\n${words}`, 'NGN')?.lines).toHaveLength(1)
  })
})

describe('where they are', () => {
  it.each([
    ['under their name', HEAD, '4 Mill Road, Bompai Industrial Estate, Kano'],
    ['beside it', 'Kano Feeds Ltd, 4 Mill Road, Kano\nPO No: 1', '4 Mill Road, Kano'],
    ['where the bill goes, before the head of the page', `${HEAD}Bill To: Kano Feeds Ltd\nPlot 7 Wharf Road\nApapa, Lagos\nEmail: a@b.example`, 'Plot 7 Wharf Road, Apapa, Lagos'],
    ['where the goods go, when nothing else says', 'PURCHASE ORDER\nDeliver to: Block 3, Creek Avenue, Aba\nDate: 1/2/2026', 'Block 3, Creek Avenue, Aba'],
    ['nowhere', 'Kano Feeds Limited\nPURCHASE ORDER\nPO No: 4', undefined],
    ['at ours, which is not theirs', 'Kano Feeds Limited\nPO No: 4\nDeliver to: Sola Ventures, 9 Creek Road, Apapa', undefined],
  ])('is found %s', (_where, words, at) => {
    expect(addressOn(words, 'Kano Feeds Limited', 'Sola Ventures')).toBe(at)
  })
})
