/**
 * WHAT A SAVED DOCUMENT PRINTS, ON EVERY DESIGN.
 *
 * From the record to the drawn page, because both ends can be right with
 * nothing between them: a quotation's "valid until" and a delivery's address
 * were typed in, saved, and never reached the paper.
 */

import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'

import type { Company, Customer, DocumentRecord, DocumentType } from '../../data/repositories'
import { quantity } from '../../domain/documents/types'
import { freezeLabels } from '../../domain/locale/profile'
import { stringsFor } from '../../domain/locale/data/strings'
import { DocumentPage } from '../../pdf/DocumentPage'
import { composeDocument } from '../../pdf/compose'
import { paginate } from '../../pdf/paginate'
import { TEMPLATES, type TemplateDefinition } from '../../pdf/templates'
import { composableOf, composeOptionsOf, designOf, draftOf } from './composition'

const profile = { locale: 'EN-NG' } as const

const company: Company = {
  id: 'co',
  name: 'Sola Ventures',
  localeRegion: 'NG',
  localeLanguage: 'en',
  currency: 'NGN',
  numberingPrefixes: {},
  bankFields: {},
  enabledPaymentMethods: [],
  phone: '0803 555 0142',
  email: 'sales@sola.example',
}

const customer: Customer = {
  id: 'cu',
  companyId: 'co',
  kind: 'company',
  name: 'Adeola Hardware and General Building Materials Limited',
  address: '14 Ogunlana Drive, Surulere',
  labels: [],
}

const record = (type: DocumentType, over: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id: 'd1',
  companyId: 'co',
  type,
  status: 'issued',
  customerId: 'cu',
  currency: 'NGN',
  issueDate: '2026-09-15',
  lineItems: [
    { id: 'l1', description: 'Cement', quantityMilli: quantity(2), unitPriceMinor: 500_000, taxable: true },
  ],
  issuedReference: 'DOC-0001',
  frozenLabels: freezeLabels(profile, type),
  totalMinor: 1_000_000,
  ...over,
})

const AMOUNT = '₦10,000.00'

function print(row: DocumentRecord, template: TemplateDefinition): HTMLElement {
  const design = designOf(row, company)
  const model = composeDocument(
    composableOf({
      draft: draftOf(row),
      design,
      company,
      customer,
      profile,
      reference: row.issuedReference,
      status: row.status,
      frozenLabels: row.frozenLabels,
      today: '2026-09-15',
    }),
    { ...composeOptionsOf({ company, design, strings: stringsFor('en'), assets: [] }), profile },
  )
  const pages = paginate(model, { rowsPerPage: 18, footerRowCost: 4 })
  const { container } = render(
    <DocumentPage
      model={model}
      template={template}
      page={pages[0]!}
      totalPages={1}
      formatAmount={() => AMOUNT}
      currency="NGN"
      accent="#2b3fd6"
      continuedLabel=""
    />,
  )
  return container
}

/** Every date on the page with the word beside it. */
const datesOn = (page: HTMLElement): string[] =>
  [...page.querySelectorAll('[data-dates] dt')].map(
    (word) => `${word.textContent} ${word.nextElementSibling?.textContent}`,
  )

const count = (page: HTMLElement, text: string): number =>
  (page.textContent ?? '').split(text).length - 1

const DATED: readonly [DocumentType, Partial<DocumentRecord>, string[]][] = [
  ['invoice', { dueDate: '2026-10-15' }, ['Date 15 Sep 2026', 'Due 15 Oct 2026']],
  ['quotation', { validUntil: '2026-10-01' }, ['Date 15 Sep 2026', 'Valid until 1 Oct 2026']],
  ['receipt', { dueDate: '2026-10-15' }, ['Date 15 Sep 2026']],
  [
    'waybill',
    { dispatchDate: '2026-09-18', expectedDate: '2026-09-20' },
    ['Dispatch 18 Sep 2026', 'Expected 20 Sep 2026'],
  ],
]

// Sikky is a letter and says these its own way: `pdf/letterhead/letterhead.test.tsx`.
describe.each(TEMPLATES.filter((t) => t.letterhead !== true).map((t) => [t.name, t] as const))('%s', (_name, template) => {
  it.each(DATED)('says what each date on a %s is, once', (type, dates, printed) => {
    expect(datesOn(print(record(type, dates), template))).toEqual(printed)
  })

  it('sends a delivery where it was told to go', () => {
    const page = print(record('waybill', { deliveryAddress: 'Site 4, Lekki Phase 1' }), template)
    expect(count(page, 'Site 4, Lekki Phase 1')).toBe(1)
    expect(count(page, 'Ogunlana Drive')).toBe(0)
  })

  it('prints the customer whole, and nothing of the one it took the place of (owner, 31 Dec 2026)', () => {
    const page = print({ ...record('quotation'), supersedesId: 'before' }, template)
    expect(count(page, customer.name)).toBe(1)
    expect(count(page, 'Ogunlana Drive')).toBe(1)
    expect(page.textContent).not.toMatch(/replaces|supersedes/i)
    // jsdom has no layout: the class is the only sign of a name cut short.
    expect(page.querySelector('.truncate')).toBeNull()
  })

  it('gives the phone and the email once', () => {
    const page = print(record('invoice'), template)
    expect(count(page, '0803 555 0142')).toBe(1)
    expect(count(page, 'sales@sola.example')).toBe(1)
  })

  it('has no empty box on a delivery', () => {
    const boxes = [...print(record('waybill'), template).querySelectorAll('[style*="background-color"]')]
    for (const box of boxes.filter((one) => one.childElementCount > 0)) {
      expect(box.textContent?.trim()).not.toBe('')
    }
  })

  it('falls back to the customer’s own address', () => {
    expect(count(print(record('waybill'), template), 'Ogunlana Drive')).toBe(1)
  })
})
