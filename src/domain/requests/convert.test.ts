import { describe, expect, it } from 'vitest'

import { lineDescription, quotationFromRequest } from './convert'
import type { RequestRecord } from './types'

const request: RequestRecord = {
  id: 'req_1',
  companyId: 'co_1',
  number: 'REQ-0012',
  customerId: 'cu_1',
  buyerReference: '080743',
  receivedAt: '2026-12-01',
  changedAt: '2026-12-01',
  pages: [],
  lineItems: [
    { description: 'Hex bolt M12', quantityMilli: 200_000, itemNumber: '32A66-10101' },
    { description: 'Washers', quantityMilli: 50_000, unit: 'boxes' },
  ],
}

const made = () => quotationFromRequest(request, { currency: 'NGN', lineId: (i) => `li_${i}` })

describe('A request becomes a quotation, prices left blank (Rule #3)', () => {
  it('carries the buyer and every line', () => {
    const quotation = made()
    expect(quotation.type).toBe('quotation')
    expect(quotation.customerId).toBe('cu_1')
    expect(quotation.lineItems).toHaveLength(2)
    // Known already, so there is nobody to offer.
    expect(quotation.offerCustomer).toBeUndefined()
  })

  it('offers a buyer nobody has saved yet, by name', () => {
    const { customerId: _known, ...unmatched } = request
    const options = { currency: 'NGN', lineId: (i: number) => `li_${i}` }
    const quotation = quotationFromRequest({ ...unmatched, buyerName: 'Benin Works' }, options)
    expect(quotation.customerId).toBeUndefined()
    expect(quotation.offerCustomer).toBe('Benin Works')
    // Left blank on purpose is not a name.
    expect(quotationFromRequest({ ...unmatched, buyerName: '' }, options).offerCustomer).toBeUndefined()
  })

  it('carries quantities and units untouched', () => {
    const [bolts, washers] = made().lineItems
    expect(bolts?.quantityMilli).toBe(200_000)
    expect(washers?.quantityMilli).toBe(50_000)
    expect(washers?.unit).toBe('boxes')
  })

  it('leaves every price EMPTY — the answer is the seller’s to give', () => {
    for (const line of made().lineItems) {
      expect(line.unitPriceMinor).toBeUndefined()
    }
  })

  it('taxes the lines like any line somebody types', () => {
    for (const line of made().lineItems) expect(line.taxable).toBe(true)
  })

  it('quotes the buyer’s own part number back at them', () => {
    expect(made().lineItems[0]?.description).toBe('32A66-10101 – Hex bolt M12')
  })

  it('does not say the part number twice when the OCR already carried it', () => {
    expect(
      lineDescription({ description: 'Hex bolt 32A66-10101', quantityMilli: 1, itemNumber: '32A66-10101' }),
    ).toBe('Hex bolt 32A66-10101')
  })

  it('manages with only one of the two', () => {
    expect(lineDescription({ description: 'Washers', quantityMilli: 1 })).toBe('Washers')
    expect(lineDescription({ description: '', quantityMilli: 1, itemNumber: 'P9' })).toBe('P9')
  })
})
