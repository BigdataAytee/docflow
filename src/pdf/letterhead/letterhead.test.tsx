import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { addressedTo } from '../../domain/documents/addressed'
import { composableOf, designOf } from '../../features/documents/composition'
import { documentSheets } from '../../features/documents/LivePreview'
import type { DocumentType } from '../../domain/documents/types'
import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import { serialsOf } from '../../domain/deliveries/ledger'
import { particularsOf, withParticular } from '../../domain/documents/particulars'
import { money } from '../../domain/money/money'
import { amountInWords } from '../../domain/money/words'
import { madeFrom, onSamePaper } from '../../features/documents/onPaper'
import { letterDay, lettered } from './sikky'

afterEach(cleanup)

const customer = { id: 'cu_1', companyId: 'co_1', name: 'Okoro & Sons', kind: 'company', address: '14 Broad Street, Lagos' } as never

const pageWith = (input: Record<string, unknown>) => page('waybill', {}, 'sikky', input)
const page = (type: DocumentType, over: Record<string, unknown> = {}, templateId = 'sikky', input: Record<string, unknown> = {}) => {
  const document = composableOf({
    draft: {
      type, currency: 'NGN', issueDate: '2026-12-04', customerId: 'cu_1',
      lineItems: [
        { id: 'a', description: 'Oil filter', quantityMilli: 2_000, unitPriceMinor: 1_500_00, taxable: true },
        { id: 'b', description: 'Air filter', quantityMilli: 1_000, unitPriceMinor: 2_000_00, taxable: true },
      ],
      ...over,
    },
    design: { ...designOf(undefined, null), templateId }, company: null, customer, profile: { locale: 'EN-NG' }, reference: 'NO-7', status: 'draft', today: '2026-12-04', ...input,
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
    expect(paper.textContent).toContain(type === 'quotation' ? '4TH December 2026.' : 'Date: 04/12/2026')
    expect(paper.textContent).toContain('NO-7')
    expect(words(paper).includes('Dear Sir,')).toBe(type === 'quotation')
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
    expect(sent.querySelector('[data-addressed]')?.textContent).toBe('To: The Procurement Manager\nOkoro & Sons\nSite 4, Lekki')
  })

  it('says nothing of delivery at its foot, and keeps what its own terms say (owner, 28 Dec 2026)', () => {
    expect(page('quotation').textContent).not.toMatch(/delivery time|availability|in stock/i)
    const own = page('quotation', { terms: 'Your reference: 7\nDelivery time: 3 weeks' })
    expect(own.querySelector('[data-note-block]')?.textContent).toContain('Delivery time: 3 weeks')
    expect(own.textContent?.split(/delivery time/i)).toHaveLength(2)
  })

  it('writes the day and the address as the paper does', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map((day) => letterDay({ year: 2026, month: 1, day }).raised).join(' ')).toBe('ST ND RD TH TH TH TH ST ND RD ST')
    expect(lettered('quotation', 'Ade', '5, Broad Street, Ibadan')).toBe('The Procurement Manager\nAde\n5, Broad Street,\nIbadan')
    expect(lettered('invoice', '', undefined)).toBe('The Chief Accountant')
    expect(addressedTo('  ', 'Ade')).toEqual({})
  })

  it('says who it is for once, and keeps the lines as they were written (owner, 31 Dec 2026)', () => {
    expect(lettered('quotation', 'The Procurement Manager', 'Ade Mills Plc\nIjora, Lagos')).toBe('The Procurement Manager\nAde Mills Plc\nIjora, Lagos')
    expect(lettered('quotation', 'Procurement Manager', 'Ade Mills Plc, Ijora, Lagos').match(/procurement manager/gi)).toHaveLength(1)
    expect(lettered('quotation', 'Ade Mills Plc', 'The Procurement Manager\nAde Mills Plc\nIjora')).toBe('Ade Mills Plc\nThe Procurement Manager\nIjora')
    expect(lettered('quotation', 'Ade Mills Plc', 'Ijora, Lagos\nNigeria')).toBe('The Procurement Manager\nAde Mills Plc\nIjora, Lagos\nNigeria')
    expect(page('quotation').textContent?.match(/procurement manager/gi)).toHaveLength(1)
  })
})

describe('Their invoice and their waybill (owner, 28 Dec 2026)', () => {
  const terms = 'Your reference: PR 004215\nTIN NO: 12345678-0001\nPay in 30 days'

  it('has the number, the order, the day and the TIN beside the address, and says none of them twice', () => {
    for (const type of ['invoice', 'waybill', 'receipt'] as const) {
      const paper = page(type, { terms })
      expect([...paper.querySelectorAll('[data-beside] p')].map((each) => each.textContent), type).toEqual(['NO-7', 'L.P.O: PR 004215', 'Date: 04/12/2026', 'TIN NO: 12345678-0001'])
      expect(paper.textContent?.split('PR 004215'), type).toHaveLength(2)
      expect(paper.querySelector('[data-note-block]')?.textContent?.includes('Pay in 30 days') ?? false, type).toBe(type === 'invoice')
      expect([...paper.querySelectorAll('[data-signed] p')].map((each) => each.textContent), type).toEqual(['Manager’s Signature', 'Customer’s Signature'])
    }
    expect(page('invoice').querySelectorAll('[data-beside] p')).toHaveLength(2)
  })

  it('rules an invoice, adds it up in the table and writes it out', () => {
    const paper = page('invoice', { taxRatePpm: 75_000, whtRatePpm: 20_000 })
    expect(paper.querySelector('[data-ruled]')).not.toBeNull()
    expect([...paper.querySelectorAll('[data-sum]')].map((row) => [...row.children].slice(3).map((each) => each.textContent))).toEqual([
      ['TOTAL', '₦5,000.00'], ['VAT', '₦375.00'], ['WHT', '−₦100.00'], ['GRAND TOTAL', '₦5,275.00'],
    ])
    expect(paper.querySelector('[data-words]')?.textContent).toBe('AMOUNT IN WORDS: Five Thousand, Two Hundred and Seventy Five naira only.')
    expect(paper.querySelector('[data-addressed]')?.textContent).toContain('The Chief Accountant')
    expect(page('waybill').querySelector('[data-ruled], [data-sum], [data-words]')).toBeNull()
  })

  it('asks for the rest of the money when some has come', () => {
    const paper = page('invoice', { billedTotalMinor: 5_000_00, deductions: [{ paidAt: '2026-11-02', amountMinor: 2_000_00 }] })
    const rows = [...paper.querySelectorAll('[data-sum]')].map((row) => row.lastElementChild?.textContent)
    expect(rows.slice(-3)).toEqual(['₦5,000.00', '−₦2,000.00', '₦3,000.00'])
    expect(paper.querySelector('[data-words]')?.textContent).toContain('Three Thousand naira only.')
  })

  it('keeps the numbers the order gave', () => {
    const lines = [{ id: 'a' }, { id: 'b' }, { id: 'c' }].map(({ id }) => ({ id, description: id, quantityMilli: 1_000, taxable: true }))
    const order = { id: 'o', type: 'invoice', status: 'issued', lineItems: lines } as const
    const waybill = { type: 'waybill', convertedFromId: 'o' } as const
    expect(serialsOf([order], waybill, [lines[1]!, lines[2]!])).toEqual([2, 3])
    expect(serialsOf([order], waybill, [lines[1]!, { ...lines[2]!, id: 'x', description: 'not ordered' }])).toBeUndefined()
    expect([...pageWith({ serials: [3, 12] }).querySelectorAll('tbody tr')].map((row) => row.firstElementChild?.textContent)).toEqual(['3.', '12.'])
  })

  it('is on no other design', () => {
    const other = page('invoice', { terms }, 'classic')
    expect(other.querySelector('[data-beside], [data-signed], [data-ruled], [data-words]')).toBeNull()
    expect(other.textContent).not.toContain('L.P.O')
  })

  it('goes with what is made from it, and from no other design', () => {
    const from = { id: 'q', type: 'quotation', templateId: 'sikky', terms, deliveryAddress: 'The Procurement Manager\nOkoro & Sons\nPlot 9' } as never
    const draft = { type: 'invoice', status: 'draft', currency: 'NGN', lineItems: [], totalMinor: 0, convertedFromId: 'q' } as const
    expect(madeFrom(draft)).toBe('q')
    expect(onSamePaper(from, draft, { letterhead: 'sikky' } as never)).toEqual({ ...draft, templateId: 'sikky', terms: 'Your reference: PR 004215\nTIN NO: 12345678-0001', deliveryAddress: 'The Chief Accountant\nOkoro & Sons\nPlot 9' })
    expect(onSamePaper({ ...(from as object), templateId: 'classic' } as never, draft, { letterhead: 'sikky' } as never)).toEqual(draft)
    expect(onSamePaper(from, draft, { id: 'c' } as never), 'somebody else').toEqual(draft)
    expect(onSamePaper(null, { ...draft, templateId: 'sikky' }, { id: 'c' } as never), 'a copy').toEqual(draft)
  })

  it('reads and writes the two lines however they were typed', () => {
    expect(particularsOf('LPO No: 00004321\nT.I.N', 'TIN: 9-1')).toEqual({ order: '00004321', tin: '9-1' })
    expect(withParticular('Pay in 30 days\nTIN NO: 1', 'tin', '2')).toBe('TIN NO: 2\nPay in 30 days')
    expect(withParticular('TIN NO: 1', 'tin', ' ')).toBeUndefined()
  })

  it.each([
    [114_517_000, 'One Million, One Hundred and Forty Five Thousand, One Hundred and Seventy naira only.'],
    [100_005_00, 'One Hundred Thousand and Five naira only.'],
    [20_00, 'Twenty naira only.'],
    [1_50, 'One naira, Fifty kobo only.'],
    [0, 'Zero naira only.'],
    [1_000_000_00, 'One Million naira only.'],
  ])('writes %s out', (minor, said) => {
    expect(amountInWords(money('NGN', minor))).toBe(said)
  })
})

describe('Every item is numbered, on every design', () => {
  it.each(['classic', 'aria', 'sidebar'])('%s', (design) => {
    const paper = page('invoice', {}, design)
    expect(paper.querySelector('th')?.textContent).toBe('S/N')
    expect([...paper.querySelectorAll('[data-serial]')].map((each) => each.textContent)).toEqual(['1', '2'])
  })
})
