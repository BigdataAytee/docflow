/** Any question of most, least, how many and how much, over made-up records whose answers can be counted by hand. */
import { beforeEach, describe, expect, it } from 'vitest'

import { stringsFor } from '../../domain/locale/data/strings'
import { defaultProfile } from '../../domain/locale/profile'
import { money } from '../../domain/money/money'
import { Said } from '../../features/assistant/said'
import type { AppData } from '../store'
import { reportFor } from './ahead'
import { benchTools } from './tools'

const asks = (id: string, buyerName: string, day: string, lines: [string, number, string?][], over: object = {}) => ({
  id, companyId: 'c', number: `REQ-${id}`, buyerName, buyerReference: `RFQ 77${id}00${id}`, receivedAt: `${day}T09:00:00Z`, changedAt: day,
  lineItems: lines.map(([description, quantity, itemNumber]) => ({ description, quantityMilli: quantity * 1000, unit: 'pcs', ...(itemNumber === undefined ? {} : { itemNumber }) })),
  pages: [{ id: `p${id}`, text: '', addedAt: day }], ...over,
})
const paper = (id: string, type: string, customerId: string, issueDate: string, lines: [string, number, number][], over: object = {}) => ({
  id, companyId: 'c', type, status: 'issued', currency: 'NGN', issuedReference: `${type.slice(0, 3).toUpperCase()}-${id}`, frozenLabels: null, customerId, issueDate,
  totalMinor: lines.reduce((all, [, quantity, price]) => all + quantity * price, 0),
  lineItems: lines.map(([description, quantity, unitPriceMinor], at) => ({ id: `${id}${at}`, description, quantityMilli: quantity * 1000, unitPriceMinor, taxable: true })), ...over,
})
const paid = (id: string, customerId: string, minor: number, paidAt: string, invoiceId: string, method = 'bank_transfer') =>
  ({ id, customerId, amount: money('NGN', minor), paidAt: `${paidAt}T10:00:00Z`, method, source: 'manual', allocations: [{ invoiceId, amount: money('NGN', minor) }] })

let data: AppData
const run = (name: string, input: unknown) =>
  benchTools({ now: () => data, profile: defaultProfile(), strings: stringsFor('en'), today: () => '2026-12-25', said: new Said(), asked: () => '', files: new Map(), cards: new Map(), saved: new Map(), nextId: () => 'x', show: () => undefined, wordsOf: () => '', askToKeep: () => false, keepContact: async () => '' })(name, input)
const report = (input: object) => {
  const ran = run('get_report', input)
  expect(ran.failed, ran.text).toBeUndefined()
  return JSON.parse(ran.text)
}
const of = (rows: Record<string, unknown>[], key: string): unknown[] => rows.map((row) => row[key])

beforeEach(() => {
  data = {
    company: { id: 'c', name: 'Sola Ventures', localeRegion: 'NG', localeLanguage: 'en', currency: 'NGN' },
    customers: [['mill', 'Kano Feeds'], ['oil', 'Benue Oil'], ['quiet', 'Plateau Stores']].map(([id, name]) => ({ id, companyId: 'c', kind: 'company', name, labels: [] })),
    requests: [
      asks('1', 'Kano Feeds Ltd', '2026-10-02', [['Fuel filter, P/N 55X10-0042', 2, 'S100001'], ['Solid tyre 150/60-8', 4]]),
      // The same filter under that buyer's own store code.
      asks('2', 'Benue Oil', '2026-11-05', [['FUEL FILTER PART NO: 55X10-0042', 10, 'S900777'], ['Brake shoe for forklift, P/N BS-9100', 1]]),
      asks('3', 'Benue Oil', '2026-12-10', [['Filter, oil P/N 55X10-0042', 1], ['Solid tire 28x9-15', 30]]),
      // Put in twice: a picture of number 3.
      asks('4', 'Benue Oil', '2026-12-10', [['Filter, oil P/N 55X10-0042', 1], ['Solid tire 28x9-15', 30]], { buyerReference: 'RFQ 773003' }),
      asks('5', 'Somebody New', '2026-12-12', []),
    ],
    orders: [],
    documents: [
      paper('1', 'invoice', 'mill', '2026-10-05', [['Cement', 10, 500_000], ['Pump', 1, 9_000_000]], { dueDate: '2026-10-20' }),
      paper('2', 'invoice', 'oil', '2026-11-05', [['cement', 2, 500_000]], { dueDate: '2026-11-10' }),
      paper('3', 'invoice', 'oil', '2026-12-05', [['Cement', 4, 500_000]], { dueDate: '2026-12-10' }),
      paper('4', 'invoice', 'oil', '2026-12-06', [['Cement', 400, 500_000]], { status: 'draft', issuedReference: null }),
      paper('5', 'invoice', 'oil', '2026-12-07', [['Cement', 400, 500_000]], { status: 'void' }),
      paper('6', 'invoice', 'mill', '2026-12-08', [['Cement', 10, 500_000]], { billsBalanceOfId: '1', dueDate: '2026-12-15' }),
      paper('7', 'invoice', 'oil', '2026-12-09', [['Cement', 1, 2_000_000]], { currency: 'USD' }),
      paper('8', 'quotation', 'mill', '2026-10-01', [['Cement', 10, 500_000]]),
      paper('9', 'quotation', 'mill', '2026-10-01', [['Pump', 1, 9_000_000]]),
    ].map((each) => (each.id === '1' ? { ...each, convertedFromId: '8' } : each)),
    payments: [paid('a', 'oil', 1_000_000, '2026-11-20', '2'), paid('b', 'oil', 2_000_000, '2026-12-20', '3', 'cash')],
    expenses: [['Diesel', 'Transport', 30_000, '2026-12-01'], ['Rent', 'Office', 900_000, '2026-12-02'], ['Bus', 'Transport', 10_000, '2026-11-02']].map(([description, category, minor, spentOn], at) => ({ id: `e${at}`, companyId: 'c', description, category, amount: money('NGN', minor as number), spentOn })),
    items: [], missing: [], shares: [], creditNotes: [], assets: [], recurrences: [],
  } as unknown as AppData
})

describe('what is asked for most', () => {
  it('is one thing by its part number, whatever each buyer calls it, and one request put in twice is one', () => {
    const said = report({ of: 'requests', by: 'item' })
    expect(said.in_all.requests).toBe(4)
    expect(said.rows[0]).toMatchObject({ part_number: '55X10-0042', times: 3, quantity: '13 pcs', last: '2026-12-10', customers: ['Kano Feeds', 'Benue Oil'] })
    expect(said.with_no_items_read_off_them).toBe(1)
  })
  it('is told by kind of goods as well, for when no two asked for the very same thing', () => {
    const kinds = report({ of: 'requests', by: 'item' }).by_kind_of_goods
    expect(kinds.find(({ kind }: { kind: string }) => kind === 'tire')).toMatchObject({ times: 2, quantity: '34 pcs' })
    expect(kinds.find(({ kind }: { kind: string }) => kind === 'shoe')).toMatchObject({ times: 1 })
  })
  it('can be by how many, and the least', () => {
    expect(report({ of: 'requests', by: 'item', rank: 'quantity' }).rows[0]).toMatchObject({ quantity: '30 pcs' })
    expect(report({ of: 'requests', by: 'item', order: 'least' }).rows[0].times).toBe(1)
  })
  it('is of who asks most too, and of one customer, one thing or some days', () => {
    expect(of(report({ of: 'requests', by: 'customer' }).rows, 'customer')[0]).toBe('Benue Oil')
    expect(report({ of: 'requests', by: 'item', customer: 'kano feeds' }).in_all.requests).toBe(1)
    expect(report({ of: 'requests', by: 'customer', item: 'tyres' }).rows[0]).toMatchObject({ customer: 'Benue Oil', quantity: '30 pcs' })
    expect(report({ of: 'requests', by: 'item', from: '2026-11-01', to: '2026-11-30' }).in_all.requests).toBe(1)
  })
})

describe('what was sold', () => {
  it('is what was billed: no draft, none cancelled, no bill for the rest of another, and no two kinds of money in one sum', () => {
    const said = report({ of: 'invoices', by: 'item' })
    expect(said.in_all).toMatchObject({ invoices: 4, value: '₦170,000.00 and $20,000.00' })
    expect(said.in_all.average).toBeUndefined()
    expect(said.rows[0]).toMatchObject({ item: 'Pump', value: '₦90,000.00' })
    expect(said.rows[1]).toMatchObject({ times: 4, quantity: '17', value: '₦80,000.00 and $20,000.00' })
  })
  it('says the best customer, how late each pays, and who has bought nothing', () => {
    const rows = report({ of: 'invoices', by: 'customer' }).rows
    expect(rows[0]).toMatchObject({ customer: 'Kano Feeds', customer_id: 'mill', value: '₦140,000.00' })
    expect(rows[1].usually_pays).toBe('10 days late')
    expect(report({ of: 'invoices', by: 'customer', order: 'oldest' })).toMatchObject({ customers_with_none: 1, such_as: ['Plateau Stores'], rows: [{ customer: 'Kano Feeds', last: '2026-10-05' }, {}] })
  })
  it('says it month by month, the biggest one, and what one thing alone came to', () => {
    expect(of(report({ of: 'invoices', by: 'month' }).rows, 'month')).toEqual(['2026-12', '2026-11', '2026-10'])
    expect(report({ of: 'invoices', by: 'month', order: 'most', rank: 'value' }).rows[0].month).toBe('2026-10')
    expect(report({ of: 'invoices', by: 'each' }).rows[0]).toMatchObject({ document_id: '1', number: 'INV-1', value: '₦140,000.00' })
    expect(report({ of: 'invoices', by: 'customer', item: 'cement', customer: 'mill' }).in_all).toMatchObject({ value: '₦50,000.00', average: '₦50,000.00', quantity: '10' })
  })
  it('says how many quotations went on to something', () => {
    expect(report({ of: 'quotations', by: 'kind' }).in_all).toMatchObject({ quotations: 2, went_on_to_a_bill_or_delivery: 1 })
  })
})

describe('money in and out', () => {
  it('says how they pay, what is spent on what, and what was kept', () => {
    expect(of(report({ of: 'payments', by: 'kind' }).rows, 'kind')).toEqual(['cash', 'bank transfer'])
    expect(report({ of: 'expenses', by: 'kind' }).rows[0]).toMatchObject({ kind: 'Office', value: '₦9,000.00' })
    expect(of(report({ of: 'expenses', by: 'each', order: 'newest' }).rows, 'what')).toEqual(['Rent', 'Diesel', 'Bus'])
    expect(JSON.parse(run('get_money', {}).text)).toMatchObject({ overdue: { documents: 1, amounts: ['₦50,000.00'] }, spent_and_kept: [{ spent: '₦9,300.00', kept: '₦10,700.00' }] })
  })
  it('says nothing from a list that could not be read', () => {
    data = { ...data, missing: ['expenses'] } as AppData
    expect(run('get_report', { of: 'expenses', by: 'kind' })).toMatchObject({ failed: true })
    expect(run('get_money', {}).text).not.toContain('spent')
    expect(run('get_report', { of: 'invoices', by: 'item' }).failed).toBeUndefined()
  })
  it('says what cannot be asked, so it can be put right', () => {
    for (const input of [{ of: 'payments', by: 'item' }, { of: 'expenses', by: 'customer' }, { of: 'invoices', by: 'month', from: 'March' }]) expect(run('get_report', input).failed, JSON.stringify(input)).toBe(true)
  })
})

it('works for a business with nothing in it yet', () => {
  data = { ...data, requests: [], orders: [], documents: [], payments: [], expenses: [], customers: [] }
  for (const each of ['requests', 'purchase_orders', 'quotations', 'invoices', 'receipts', 'waybills', 'payments', 'expenses'])
    for (const by of ['month', 'kind', 'each']) expect(report({ of: each, by })).toMatchObject({ in_all: { [each]: 0 }, rows: [] })
})

it.each([
  ['What the most requested goods', { of: 'requests', by: 'item' }],
  ['which goods do customers ask for most', { of: 'requests', by: 'item' }],
  ['who asks for quotes the most', { of: 'requests', by: 'customer' }],
  ['what are my best selling items?', { of: 'invoices', by: 'item' }],
  ['which customer buys the most', { of: 'invoices', by: 'customer' }],
  ['how many quotations do I have', { of: 'quotations', by: 'kind' }],
  ['what do I spend most on', { of: 'expenses', by: 'kind' }],
  ['least requested items', { of: 'requests', by: 'item', order: 'least' }],
  ['who owes me the most', null],
  ['best selling item last month', null],
  ['how many bags did Okoro buy in 2026', null],
  ['make an invoice for the most popular item', null],
  ['display the invoice', null],
])('counts ahead only where the question plainly says what: %s', (asked, wanted) => expect(reportFor(asked)).toEqual(wanted))
