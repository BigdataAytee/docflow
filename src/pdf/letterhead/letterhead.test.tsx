import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { addressedTo } from '../../domain/documents/addressed'
import { composableOf, designOf } from '../../features/documents/composition'
import { documentSheets } from '../../features/documents/LivePreview'
import type { DocumentType } from '../../domain/documents/types'
import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import { footOf, letterDay, lettered } from './sikky'

afterEach(cleanup)

const customer = { id: 'cu_1', companyId: 'co_1', name: 'Okoro & Sons', kind: 'company', address: '14 Broad Street, Lagos' } as never

const page = (type: DocumentType, over: Record<string, unknown> = {}, templateId = 'sikky') => {
  const document = composableOf({
    draft: {
      type, currency: 'NGN', issueDate: '2026-12-04', customerId: 'cu_1',
      lineItems: [
        { id: 'a', description: 'Oil filter', quantityMilli: 2_000, unitPriceMinor: 1_500_00, taxable: true },
        { id: 'b', description: 'Air filter', quantityMilli: 1_000, unitPriceMinor: 2_000_00, taxable: true },
      ],
      ...over,
    },
    design: { ...designOf(undefined, null), templateId }, company: null, customer, profile: { locale: 'EN-NG' }, reference: 'NO-7', status: 'draft', today: '2026-12-04',
  } as never)
  const [sheet] = documentSheets(
    { document, templateId: templateId as never, composeOptions: { branding: { name: 'Any Business', nameStyle: 'classic', logoSize: 'M', showLogo: true }, dateLabels: { issued: 'Date', due: 'Due', validUntil: 'Valid until', dispatch: 'Dispatch', expected: 'Expected' }, columnLabels: { serial: 'S/N', description: 'Description', quantity: 'Qty', amount: 'Amount', unit: 'Unit' } } as never },
    { locale: 'EN-NG' } as never,
    '',
  )
  return render(
    <CompanyProvider companyId="co_1" repositories={createMemoryRepositories(emptyState())} profile={{ locale: 'EN-NG' }} language="en">
      {sheet}
    </CompanyProvider>,
  ).container
}
const words = (of: Element): string[] => [...of.querySelectorAll('p, th, td, h2')].map((each) => each.textContent ?? '')

describe('Sikky prints its own letterhead (owner, 28 Dec 2026)', () => {
  it.each([
    ['quotation', 'QUOTATION FOR REPLACEMENT PARTS'],
    ['invoice', 'INVOICE'],
    ['receipt', 'RECEIPT'],
    ['waybill', 'WAYBILL'],
  ] as const)('a %s is headed %s', (type, title) => {
    const paper = page(type)
    expect(paper.querySelector('h2')?.textContent).toBe(title)
    expect(paper.querySelectorAll('[data-letterhead] path').length).toBeGreaterThan(150)
    expect(paper.textContent).toContain('5, SADIKU STREET')
    expect(paper.textContent).toContain('4TH December 2026.')
    expect(paper.textContent).toContain('NO-7')
    expect(words(paper).includes('Dear Sir,')).toBe(type !== 'waybill')
    expect(words(paper).includes('AVAILABILITY: ALL AVAILABLE IN STOCK')).toBe(type === 'quotation')
    expect([...paper.querySelectorAll('th')].map((each) => each.textContent)).toEqual(
      type === 'waybill' ? ['S/N', 'QTY', 'DESCRIPTION'] : ['S/N', 'QTY', 'DESCRIPTION', 'UNIT PRICE', 'AMOUNT'],
    )
    const [, second] = paper.querySelectorAll('tbody tr')
    expect([...second!.children].slice(0, 3).map((each) => each.textContent)).toEqual(['2.', '1', 'Air filter'])
  })

  it('starts from the customer, and prints what was written instead, line for line', () => {
    expect(page('quotation').querySelector('[data-addressed]')?.textContent).toBe('The Procurement Manager\nOkoro & Sons\n14 Broad Street,\nLagos')
    const written = 'The Manager\nOkoro & Sons\nPlot 9'
    expect(page('quotation', { deliveryAddress: written }).querySelector('[data-addressed]')?.textContent).toBe(written)
    // On another design it is an address under a name, not the name twice.
    const other = page('quotation', { deliveryAddress: written }, 'classic').textContent ?? ''
    expect(other).toContain('Plot 9')
    expect(other).not.toContain('The Manager')
    expect(other.split('Okoro & Sons')).toHaveLength(2)
  })

  it('says the other dates, and where a delivery goes', () => {
    const paper = page('quotation', { validUntil: '2026-12-20' })
    expect(paper.textContent).toContain('Valid until: 20 Dec 2026')
    const sent = page('waybill', { deliveryAddress: 'Site 4, Lekki' })
    expect(sent.querySelector('[data-addressed]')?.textContent).toBe('The Procurement Manager\nOkoro & Sons\nSite 4, Lekki')
  })

  it('lets the terms say otherwise, once', () => {
    expect(footOf('Your reference: 7\nDelivery time: 3 weeks')).toEqual({ standing: ['DELIVERY TIME: 3 WEEKS', 'AVAILABILITY: ALL AVAILABLE IN STOCK'], rest: 'Your reference: 7' })
  })

  it('writes the day and the address as the paper does', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map((day) => letterDay({ year: 2026, month: 1, day }).raised).join(' ')).toBe('ST ND RD TH TH TH TH ST ND RD ST')
    expect(lettered('Ade', '5, Broad Street, Ibadan')).toBe('The Procurement Manager\nAde\n5, Broad Street,\nIbadan')
    expect(lettered('', undefined)).toBe('The Procurement Manager')
    expect(addressedTo('  ', 'Ade')).toEqual({})
  })
})

describe('Every item is numbered, on every design', () => {
  it.each(['classic', 'aria', 'sidebar'])('%s', (design) => {
    const paper = page('invoice', {}, design)
    expect(paper.querySelector('th')?.textContent).toBe('S/N')
    expect([...paper.querySelectorAll('[data-serial]')].map((each) => each.textContent)).toEqual(['1', '2'])
  })
})
