/** How a waybill ends: what is still to come, or that the order is complete. */
import { render } from '@testing-library/react'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { stringsFor } from '../domain/locale/data/strings'
import { type ComposableDocument, composeDocument } from './compose'
import { DocumentPage } from './DocumentPage'
import { ROWS_PER_PAGE, footerCostOf, paginate, rowsAreComplete } from './paginate'
import { templateById } from './templates'

const strings = stringsFor('en')
const line = (id: string, count: number) => ({ id, description: id, quantityMilli: count * 1000, unitPriceMinor: 500_000, taxable: true })
const waybill = (stillToFollow?: ComposableDocument['stillToFollow'], goods = 1): ComposableDocument => ({
  type: 'waybill', status: 'issued', currency: 'NGN', reference: 'WAY-1', issueDate: '2026-12-26', frozenLabels: null, party: { name: 'Golden Sugar' },
  lineItems: Array.from({ length: goods }, (_, index) => line(`Alternator ${index + 1}`, 4)),
  ...(stillToFollow === undefined ? {} : { stillToFollow }),
})
const model = (document: ComposableDocument) =>
  composeDocument(document, {
    profile: { locale: 'EN-NG' },
    branding: { name: 'Acme', nameStyle: 'classic', logoSize: 'M', showLogo: false },
    columnLabels: { description: 'Description', goods: 'Goods', quantity: 'Quantity', amount: 'Amount', unit: 'Unit' },
    followingLabels: strings.deliveries,
    carrierLabels: { heading: strings.deliveries.broughtBy, driver: strings.totals.driver, vehicle: strings.totals.vehicle },
  })
const pagesOf = (document: ComposableDocument) => {
  const made = model(document)
  return { made, pages: paginate(made, { rowsPerPage: ROWS_PER_PAGE, footerRowCost: footerCostOf(made) }) }
}
const printed = (document: ComposableDocument): string => {
  const { made, pages } = pagesOf(document)
  return pages.map((page) => render(<DocumentPage model={made} page={page} template={templateById('minimal' as never)} totalPages={pages.length} currency="NGN" accent="#0F6E56" formatAmount={() => 'MONEY'} />).container.textContent ?? '').join('\n')
}

describe('how a waybill ends', () => {
  it('a partial one lists what is still to follow, and how many', () => {
    const paper = printed(waybill([{ description: 'Starter motor', quantityMilli: 1000 }]))
    expect(paper).toMatch(/Still to follow\s*Starter motor\s*1/)
    expect(paper).not.toContain('Order complete')
  })
  it('a complete one says so, and lists nothing', () => {
    const paper = printed(waybill([]))
    expect(paper).toContain('Order complete')
    expect(paper).not.toContain('Still to follow')
  })
  it('one that answers no order says neither', () => {
    expect(printed(waybill())).not.toMatch(/Still to follow|Order complete/)
  })
  it('never a price, even when its lines have one', () => {
    const { made } = pagesOf(waybill([{ description: 'Starter motor', quantityMilli: 1000 }]))
    expect(made.columns.map((column) => column.key)).toEqual(['description', 'quantity'])
    expect(made.rows.every((row) => row.amount === undefined)).toBe(true)
    expect(made.totals).toBeNull()
    expect(printed(waybill([{ description: 'Starter motor', quantityMilli: 1000 }]))).not.toMatch(/MONEY|₦|NGN/)
  })
  it('names who is bringing it, and in what, and only what was given', () => {
    const paper = printed({ ...waybill([]), driverName: 'Musa', vehicleNumber: 'LAG-482-XA' })
    expect(paper).toMatch(/Brought by\s*Driver: Musa\s*Vehicle: LAG-482-XA/)
    expect(printed({ ...waybill([]), driverName: '  ' })).not.toMatch(/Brought by|Driver/)
    expect(printed({ ...waybill([]), type: 'invoice', driverName: 'Musa' })).not.toMatch(/Musa/)
  })
  it('no other document says it', () => {
    expect(model({ ...waybill([]), type: 'invoice' }).rows.some((row) => row.part !== undefined)).toBe(false)
  })
  it('however long the list, all of it prints, and its words never stand alone at the foot of a page', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 40 }), (goods, left) => {
        const { made, pages } = pagesOf(waybill(Array.from({ length: left }, (_, index) => ({ description: `Later ${index}`, quantityMilli: 1000 })), goods))
        expect(rowsAreComplete(made, pages)).toBe(true)
        for (const page of pages) expect(page.rows[page.rows.length - 1]?.part).not.toBe('heading')
      }),
    )
  })
})
