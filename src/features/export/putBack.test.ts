/**
 * A backup, put back: every store, every kind of record, compared whole.
 *
 * Filled by hand rather than through the app, so a field a store drops on the
 * way in or out shows as a difference instead of never having been there.
 */
import { describe, expect, it } from 'vitest'

import { HARNESSES } from '../../data/repositories/harness'
import type { AllRecords, DocumentRecord } from '../../data/repositories'
import { quantity } from '../../domain/documents/types'
import { money } from '../../domain/money/money'
import { archiveJson, exportArchive } from './archive'
import { readArchive } from './restore'

const OLD = 'co_old_phone'
const NEW = 'co_new_phone'
const PICTURE = 'data:image/png;base64,iVBORw0KGgo='
const naira = (minor: number) => money('NGN', minor)
const words = (printedTitle: string) => ({
  printedTitle,
  partyLabel: 'Bill to',
  signatureCaption: 'AUTHORISED SIGNATURE',
  language: 'en' as const,
})
const line = { id: 'li_1', description: 'Panels', quantityMilli: quantity(4), unitPriceMinor: 250_00, taxable: true }

const invoice: DocumentRecord = {
  id: 'doc_inv',
  companyId: OLD,
  type: 'invoice',
  status: 'sent',
  customerId: 'cus_1',
  currency: 'NGN',
  lineItems: [line],
  issueDate: '2026-09-01',
  dueDate: '2026-09-30',
  // Listed before the quotation it came from: the order must not matter.
  convertedFromId: 'doc_quo',
  signatureAssetId: 'ast_1',
  taxRatePpm: 75_000,
  issuedReference: 'INV-0042',
  frozenLabels: words('INVOICE'),
  totalMinor: 1_075_00,
}

const everything = (companyId: string): AllRecords => ({
  company: {
    id: companyId,
    name: 'Sola Ventures',
    localeRegion: 'NG',
    localeLanguage: 'en',
    address: '4 Marina, Lagos',
    phone: '0800',
    currency: 'NGN',
    numberingPrefixes: { invoice: 'SV' },
    bankFields: { bank_name: 'GTBank' },
    enabledPaymentMethods: ['bank_transfer'],
    nameStyle: 'classic',
    logoSize: 'M',
    defaultSignatureAssetId: 'ast_1',
  },
  customers: [
    { id: 'cus_1', companyId, kind: 'company', name: 'Okoro & Sons', phone: '0801', labels: ['VIP'] },
    { id: 'cus_2', companyId, kind: 'person', name: 'Ada', labels: [], privateNote: 'pays late' },
  ],
  documents: [
    { ...invoice, companyId },
    { ...invoice, companyId, id: 'doc_draft', status: 'draft', issuedReference: null, frozenLabels: null },
    {
      ...invoice,
      companyId,
      id: 'doc_quo',
      type: 'quotation',
      status: 'accepted',
      issuedReference: 'QUO-0007',
      frozenLabels: words('QUOTATION'),
    },
  ],
  payments: [
    {
      id: 'pay_1',
      customerId: 'cus_1',
      amount: naira(500_00),
      paidAt: '2026-09-11T10:00:00Z',
      method: 'cash',
      source: 'manual',
      allocations: [{ id: 'al_1', paymentId: 'pay_1', invoiceId: 'doc_inv', amount: naira(500_00) }],
    },
  ],
  items: [{ id: 'itm_1', companyId, name: 'Panels', lastPrice: naira(250_00), timesUsed: 3 }],
  expenses: [{ id: 'exp_1', companyId, description: 'Diesel', amount: naira(20_00), spentOn: '2026-09-02' }],
  shares: [
    { id: 'shr_1', companyId, action: 'shared', entity: 'document', recordId: 'doc_inv', at: '2026-09-01T11:00:00Z', channel: 'sheet' },
  ],
  credits: [
    {
      id: 'crn_1',
      companyId,
      invoiceId: 'doc_inv',
      amount: naira(75_00),
      reference: 'CRN-0001',
      reason: 'One panel cracked',
      issuedAt: '2026-09-12',
      invoiceReference: 'INV-0042',
      invoiceTotal: naira(1_075_00),
    },
  ],
  assets: [{ id: 'ast_1', companyId, kind: 'signature', dataUrl: PICTURE, createdAt: '2026-03-01T00:00:00.000Z' }],
  requests: ['REQ-0002', 'REQ-0001'].map((number) => ({
    id: `req_${number}`,
    companyId,
    number,
    receivedAt: '2026-12-20',
    changedAt: '2026-12-20T09:00:00Z',
    lineItems: [{ description: 'Hex bolt M12', quantityMilli: quantity(200) }],
    pages: [],
    version: 3,
  })),
  recurrences: [{ companyId, sourceDocumentId: 'doc_inv', dayOfMonth: 1, startedOn: '2026-09-01' }],
})

for (const harness of HARNESSES) {
  describe(`A backup put back, ${harness.name}`, () => {
    it('comes back whole, through the file, under this phone’s own business', async () => {
      const first = await harness.create([OLD])
      await first.repositories.putBack?.(OLD, everything(OLD))
      const { archive, complete } = await exportArchive(first.repositories, OLD)
      expect(complete).toBe(true)

      const read = readArchive(archiveJson(archive))
      expect(read.problems).toEqual([])
      const second = await harness.create([NEW])
      await second.repositories.putBack?.(NEW, read.archive!)
      const { meta: _meta, ...held } = (await exportArchive(second.repositories, NEW)).archive
      const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)
      const wanted = everything(NEW)
      expect({ ...held, documents: [...held.documents].sort(byId) }).toEqual({
        ...wanted,
        documents: [...wanted.documents].sort(byId),
      })
      // And it carries on counting from there, rather than starting again.
      const next = await second.repositories.requests.create(
        { companyId: NEW, receivedAt: '2026-12-21', changedAt: '2026-12-21T09:00:00Z', lineItems: [], pages: [] },
        { idempotencyKey: 'next' },
      )
      expect(next.number).toBe('REQ-0003')
      await first.dispose()
      await second.dispose()
    })

    it('refuses a store that holds anything, and changes nothing', async () => {
      const store = await harness.create([NEW])
      const { repositories } = store
      await repositories.customers.create({ companyId: NEW, kind: 'person', name: 'Mine', labels: [] }, { idempotencyKey: 'a' })
      await expect(repositories.putBack?.(NEW, everything(OLD))).rejects.toThrow('records here already')
      expect((await repositories.customers.list(NEW)).map((row) => row.name)).toEqual(['Mine'])
      expect(await store.count('documents')).toBe(0)
      expect((await repositories.companies.get(NEW))?.name).not.toBe('Sola Ventures')
      await store.dispose()
    })

    // Nothing in the memory store can fail part-way: it has no disk and no rules.
    it.skipIf(harness === HARNESSES[0])('is all or nothing: one bad record and none are kept', async () => {
      const store = await harness.create([NEW])
      const good = everything(OLD)
      const twice = { ...good, payments: [{ ...good.payments[0]!, allocations: null as never }] }
      await expect(store.repositories.putBack?.(NEW, twice)).rejects.toThrow()
      expect(await store.repositories.customers.list(NEW)).toEqual([])
      expect(await store.count('documents')).toBe(0)
      await store.dispose()
    })
  })
}
