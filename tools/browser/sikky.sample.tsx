/** Sikky's paper with made-up goods on it, for `sikky.test.ts` to measure. */
import { renderToStaticMarkup } from 'react-dom/server'

import type { DocumentType } from '../../src/domain/documents/types'
import { composableOf, designOf } from '../../src/features/documents/composition'
import { documentSheets } from '../../src/features/documents/LivePreview'

const GOODS = ['Oil filter', 'Air filter element', 'Sewage pump', 'Forklift tyre 6.00-9', 'Hydraulic hose assembly', 'Drive belt', 'Pressure gauge', 'Bearing kit', 'Battery charger 48V', 'Compressor oil, 20 litres']

export const paper = (type: DocumentType, count: number): string[] =>
  documentSheets(
    {
      document: composableOf({
        draft: {
          type, currency: 'NGN', whtRatePpm: 20_000, terms: 'Your reference: PR 004215\nTIN NO: 12345678-0001', issueDate: '2026-12-04', customerId: 'cu_1',
          lineItems: Array.from({ length: count }, (_, at) => ({ id: `l${at}`, description: GOODS[at % GOODS.length] ?? '', quantityMilli: ((at % 4) + 1) * 1000, unitPriceMinor: 4_500_000 + at * 125_000, taxable: true, ...(at % 3 === 0 ? { unit: 'pcs' } : {}) })),
        },
        design: { ...designOf(undefined, null), templateId: 'sikky', discountPercent: 5 },
        company: null,
        customer: { id: 'cu_1', companyId: 'co_1', name: 'Okoro & Sons Limited', kind: 'company', address: '14 Broad Street, Lagos' },
        profile: { locale: 'EN-NG' }, reference: { quotation: 'QUO-0042', invoice: 'INV-0042', receipt: 'REC-0042', waybill: 'WB-0042' }[type], status: 'draft', today: '2026-12-04',
        ...(type === 'waybill' ? { serials: Array.from({ length: count }, (_, at) => at + 3) } : {}),
        payment: { amount: { currency: 'NGN', minor: 9_000_000 }, at: '2026-12-04', method: 'Bank transfer' },
      } as never),
      templateId: 'sikky',
      composeOptions: {
        branding: { name: 'Sola Ventures', nameStyle: 'classic', logoSize: 'M', showLogo: true, phone: '0803 555 0142' },
        columnLabels: { serial: 'S/N', description: 'Description', quantity: 'Qty', amount: 'Amount', unit: 'Unit' },
        bankValues: { bank_name: 'Any Bank', account_name: 'Sola Ventures', account_number: '0123456789' },
        subtotalLabel: 'Subtotal', discountLabel: 'Discount', noteLabel: 'Note',
        note: 'Your reference: PR 0042\nValid for 14 days\nPrices exclude VAT',
      } as never,
    },
    { locale: 'EN-NG' } as never,
    'Next',
  ).map((sheet) => renderToStaticMarkup(sheet))
