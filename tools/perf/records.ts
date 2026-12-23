/**
 * A YEAR OR SO OF SOMEBODY'S RECORDS, as a backup file, for measuring with.
 *
 * An empty app is always fast. These are the numbers a busy trader gets to:
 * 300 enquiries with 400 pictures of ordinary size, 600 documents, 150
 * customers. Made up, and the same every time.
 */
import { randomBytes } from 'node:crypto'

import type { AllRecords, DocumentRecord } from '../../src/data/repositories'
import { quantity, type DocumentType } from '../../src/domain/documents/types'
import { money } from '../../src/domain/money/money'

const OLD = 'co_perf'
const PARTS = ['Hex bolt', 'Oil filter', 'Brake shoe', 'Conveyor roller', 'Gearbox seal', 'Drive belt', 'Hydraulic hose', 'Battery charger']
const PLACES = ['Agbara', 'Apapa', 'Ikorodu', 'Kano', 'Onitsha', 'Port Harcourt']
const day = (back: number): string => new Date(Date.UTC(2026, 11, 20) - back * 86_400_000).toISOString().slice(0, 10)
const four = (n: number): string => String(n).padStart(4, '0')

/** The words of one page, forty lines of them, with boxes like the reader's. */
function pageOf(n: number) {
  const lines = [
    `RFQ ${80_000 + n} from Trader ${n % 150} Ltd`,
    `Delivery Location: ${PLACES[n % PLACES.length]}`,
    ...Array.from({ length: 38 }, (_, row) => {
      const part = PARTS[(n + row) % PARTS.length]
      return `${row + 1} P${100_000 + n * 40 + row} ${part} grade ${row % 9} with fittings and gasket ${1 + (row % 20)}.00`
    }),
  ]
  const text = lines.join('\n')
  const words: [number, number, number, number, number, number][] = []
  for (const found of text.matchAll(/\S+/g)) {
    const at = words.length
    words.push([found.index, found.index + found[0].length, (at % 9) / 9, Math.floor(at / 9) / 60, 0.09, 0.012])
  }
  return { text, words }
}

/** `picture` is a real JPEG; bytes after its end make each one its own, and its real size. */
export function yearOfRecords(picture: Buffer, thumb: string, size = 220_000): string {
  const own = (): string =>
    `data:image/jpeg;base64,${Buffer.concat([picture, randomBytes(Math.max(0, size - picture.length))]).toString('base64')}`
  const assets: AllRecords['assets'][number][] = []
  const requests = Array.from({ length: 300 }, (_, n) => ({
    id: `req_${n}`,
    companyId: OLD,
    number: `REQ-${four(n + 1)}`,
    receivedAt: day(300 - n),
    changedAt: `${day(300 - n)}T09:00:00.000Z`,
    buyerName: `Trader ${n % 150} Ltd`,
    buyerReference: String(80_000 + n),
    lineItems: [{ description: PARTS[n % PARTS.length] ?? '', quantityMilli: quantity(4), itemNumber: `P${100_000 + n * 40}` }],
    pages: Array.from({ length: n % 3 === 0 ? 2 : 1 }, (_page, at) => {
      const id = `ast_${n}_${at}`
      assets.push({ id, companyId: OLD, kind: 'request_page', dataUrl: own(), createdAt: `${day(300 - n)}T09:00:00.000Z` })
      return { id: `pg_${n}_${at}`, assetId: id, thumb, ...pageOf(n + at * 1000), addedAt: `${day(300 - n)}T09:00:00.000Z` }
    }),
  }))
  const kinds: readonly [DocumentType, string, string][] = [
    ['invoice', 'INV', 'INVOICE'],
    ['quotation', 'QUO', 'QUOTATION'],
    ['receipt', 'RCT', 'RECEIPT'],
    ['waybill', 'WAY', 'WAYBILL'],
  ]
  const documents = Array.from({ length: 600 }, (_, n): DocumentRecord => {
    const [type, prefix, printedTitle] = kinds[n % 4] ?? kinds[0]!
    return {
      id: `doc_${n}`,
      companyId: OLD,
      type,
      status: type === 'waybill' ? 'dispatched' : type === 'receipt' ? 'issued' : 'sent',
      customerId: `cus_${n % 150}`,
      currency: 'NGN',
      lineItems: Array.from({ length: 5 }, (_line, row) => ({
        id: `li_${n}_${row}`,
        description: `${PARTS[(n + row) % PARTS.length]} ${n}`,
        quantityMilli: quantity(row + 1),
        unitPriceMinor: 250_00,
        taxable: false,
      })),
      issueDate: day(300 - Math.floor(n / 2)),
      dueDate: day(270 - Math.floor(n / 2)),
      issuedReference: `${prefix}-${four(Math.floor(n / 4) + 1)}`,
      frozenLabels: { printedTitle, partyLabel: 'Bill to', signatureCaption: 'AUTHORISED SIGNATURE', language: 'en' },
      totalMinor: type === 'waybill' ? 0 : 3_750_00,
    }
  })
  const records: AllRecords = {
    company: { id: OLD, name: 'Sola Ventures', localeRegion: 'NG', localeLanguage: 'en', currency: 'NGN', numberingPrefixes: {}, bankFields: {}, enabledPaymentMethods: ['bank_transfer'], nameStyle: 'classic', logoSize: 'M' },
    customers: Array.from({ length: 150 }, (_, n) => ({
      id: `cus_${n}`, companyId: OLD, kind: 'company' as const, name: `Trader ${n} Ltd`, phone: `0801${1_000_000 + n}`, labels: [],
    })),
    documents,
    payments: documents.filter((one) => one.type === 'invoice').slice(0, 100).map((one, n) => ({
      id: `pay_${n}`,
      customerId: one.customerId ?? '',
      amount: money('NGN', 1_000_00),
      paidAt: `${one.issueDate}T10:00:00Z`,
      method: 'cash' as const,
      source: 'manual' as const,
      allocations: [{ id: `al_${n}`, paymentId: `pay_${n}`, invoiceId: one.id, amount: money('NGN', 1_000_00) }],
    })),
    items: PARTS.map((name, n) => ({ id: `itm_${n}`, companyId: OLD, name, lastPrice: money('NGN', 250_00), timesUsed: 3 })),
    expenses: [], shares: [], credits: [], assets,
    requests: [...requests].reverse(),
    recurrences: [],
  }
  const counts = Object.fromEntries(Object.entries(records).flatMap(([part, rows]) => (Array.isArray(rows) ? [[part, rows.length]] : [])))
  return JSON.stringify({ meta: { archiveVersion: 2, exportedAt: '2026-12-20T10:00:00.000Z', companyId: OLD, notes: [], counts }, ...records })
}
