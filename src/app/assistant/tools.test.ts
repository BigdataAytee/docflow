/** The tools over real shapes of record: what they find, what they refuse, and that they write nothing. */
import { beforeEach, describe, expect, it } from 'vitest'

import { TOOLS } from '../../../worker/tools'
import type { DocumentRecord } from '../../data/repositories'
import { stringsFor } from '../../domain/locale/data/strings'
import { defaultProfile } from '../../domain/locale/profile'
import { money } from '../../domain/money/money'
import type { Card, DocumentCard } from '../../features/assistant/cards'
import { draftFrom } from '../../features/assistant/cards'
import { Said } from '../../features/assistant/said'
import { shownTotalOf } from '../derive'
import type { AppData } from '../store'
import type { GivenFile } from './bench'
import { wantsTaxInTotal } from './drafting'
import { type Ran, benchTools } from './tools'

const RFQ = `FLOUR MILLS PLC  procurement@fmn.example
REF: PR 0099231   Delivery location: Apapa, Lagos
1  32A66-10101  STARTER ASSY 24V   2 PCS
2  32A68-00401  ALTERNATOR   1 PCS
3  MD-332-1  FUEL PIPE   6 PCS`

const document = (over: Partial<DocumentRecord>): DocumentRecord => ({
  id: 'd', companyId: 'c', type: 'quotation', status: 'issued', currency: 'NGN', issuedReference: 'QUO-0001', frozenLabels: null,
  totalMinor: 0, lineItems: [], issueDate: '2026-03-01', ...over,
})
const line = (id: string, description: string, unitPriceMinor?: number) => ({
  id, description, quantityMilli: 1000, taxable: true, ...(unitPriceMinor === undefined ? {} : { unitPriceMinor }),
})

let data: AppData
let said: Said
let cards: Map<string, Card>
let saved: Map<string, string>
let files: Map<string, GivenFile>
let run: (name: string, input: unknown) => Ran
const ask = (name: string, input: unknown) => {
  const ran = run(name, input)
  expect(ran.failed, ran.text).toBeUndefined()
  return JSON.parse(ran.text)
}
const last = (): DocumentCard => [...cards.values()].at(-1) as DocumentCard
const hear = (text: string): void => said.add(text)
const give = (id: string, text: string): void => {
  files.set(id, { id, name: `${id}.pdf`, file: new File([text], id), text })
  said.add(text)
}

let asked = ''
const NOTE = 'Availability: in stock\nDelivery timeline: immediate\nValidity of quote: 3 weeks\nPlease add 7.5% VAT'
let contacts: [object, string | undefined][] = []
beforeEach(() => {
  data = {
    company: { id: 'c', name: 'Sikky Ventures', localeRegion: 'NG', localeLanguage: 'en', currency: 'NGN', letterhead: 'sikky' },
    customers: [
      { id: 'fmn', companyId: 'c', kind: 'company', name: 'Flour Mills Plc', labels: [] },
      { id: 'gs', companyId: 'c', kind: 'company', name: 'Golden Sugar', labels: [] },
    ],
    documents: [
      document({ id: 'old', customerId: 'fmn', issuedReference: 'QUO-0001', issueDate: '2026-02-01', lineItems: [line('a', '32A66-10101 – STARTER ASSY 24V', 4_000_000)] }),
      document({ id: 'new', customerId: 'gs', issuedReference: 'QUO-0002', issueDate: '2026-09-01', lineItems: [line('b', 'STARTER 32A66 10101', 4_500_000)] }),
      document({ id: 'thought', status: 'draft', issuedReference: null, issueDate: '2026-12-01', lineItems: [line('c', '32A66-10101', 1)] }),
      document({ id: 'taken-back', status: 'void', issuedReference: 'QUO-0003', issueDate: '2026-12-02', lineItems: [line('d', '32A66-10101', 2)] }),
      document({ id: 'dollars', currency: 'USD', issuedReference: 'QUO-0004', issueDate: '2026-12-03', lineItems: [line('e', '32A66-10101', 3)] }),
      document({ id: 'owed', type: 'invoice', customerId: 'gs', issuedReference: 'INV-0001', issueDate: '2026-10-05', totalMinor: 10_000_000, lineItems: [line('f', 'Pump', 10_000_000)] }),
    ],
    payments: [{ id: 'p', customerId: 'gs', amount: money('NGN', 4_000_000), paidAt: '2026-12-10T10:00:00Z', source: 'manual', allocations: [{ invoiceId: 'owed', amount: money('NGN', 4_000_000) }] }],
    items: [{ id: 'i', companyId: 'c', name: 'FUEL PIPE MD-332-1', lastPrice: money('NGN', 700_000), timesUsed: 3 }],
    missing: [], orders: [], expenses: [], shares: [], creditNotes: [], assets: [], recurrences: [],
    requests: [
      {
        id: 'r1', companyId: 'c', number: 'REQ-0001', buyerName: 'Golden Sugar', receivedAt: '2026-12-01T09:00:00Z', changedAt: '2026-12-01T09:00:00Z',
        lineItems: [{ description: 'OIL FILTER', itemNumber: '37540-02100', quantityMilli: 4000 }],
        pages: [{ id: 'pg', text: 'Kindly quote 4 PCS 37540-02100 OIL FILTER, unit price 12,500', addedAt: '2026-12-01T09:00:00Z' }],
      },
    ],
  } as unknown as AppData
  said = new Said()
  asked = ''
  contacts = []
  cards = new Map()
  saved = new Map()
  files = new Map()
  let next = 0
  run = benchTools({
    askToKeep: () => true,
    asked: () => asked,
    keepContact: async (contact, id) => { contacts.push([contact, id]); return 'Contact saved' },
    wordsOf: (text) => { files.set('w', { id: 'w', name: 'w', file: new File([text], 'w'), text, typed: true }); return 'w' }, now: () => data, profile: defaultProfile(), strings: stringsFor('en'), today: () => '2026-12-25', said, files, cards, saved,
    nextId: () => `card_${++next}`,
    show: (card) => void cards.set(card.id, card),
  })
})

describe('the latest purchase order', () => {
  const order = (id: string, number: string, reference: string, receivedAt: string) =>
    ({ id, companyId: 'c', number, buyerName: 'Golden Sugar', buyerReference: reference, receivedAt, changedAt: receivedAt, lineItems: [{ description: 'Hose', quantityMilli: 2000 }], pages: [{ id: `p${id}`, text: '', addedAt: receivedAt, order: {} }] }) as never
  it('is the first of them, by the day and then by which came last, with no request among them', () => {
    data = { ...data, orders: [order('o1', 'REQ-0002', 'PO 900', '2026-12-20'), order('o2', 'REQ-0003', 'PO 100', '2026-12-20'), order('o3', 'REQ-0004', 'PO 950', '2026-12-02')] }
    const { rows, found } = ask('search_records', { kinds: ['purchase_order'] })
    expect(found).toBe(3)
    expect(rows.map((row: { request_id: string }) => row.request_id)).toEqual(['o2', 'o1', 'o3'])
    expect(rows[0]).toMatchObject({ is: 'purchase order', from: 'Golden Sugar' })
    expect(ask('read_request', { request_id: rows[0].request_id })).toMatchObject({ is: 'purchase order', lines: [{ description: 'Hose', quantity: 2 }] })
    expect(ask('search_records', { kinds: ['request'] }).rows.map((row: { request_id: string }) => row.request_id)).toEqual(['o2', 'o1', 'o3', 'r1'])
  })
})

describe('the owner’s own flow', () => {
  it('reads the enquiry, matches the customer, uses the last price, adds the markup, and only shows it', () => {
    give('f1', RFQ)
    hear('use the Sikky template, add 50% to the prices, quote this')
    const before = JSON.stringify(data)

    expect(ask('search_records', { query: 'flour mills', kinds: ['customer'] }).rows).toEqual([{ customer_id: 'fmn', customer: 'Flour Mills Plc' }])
    const [starter, alternator, pipe] = ask('find_past_prices', {
      parts: [{ part_number: '32A66-10101' }, { part_number: '32A68-00401' }, { part_number: 'MD-332-1', description: 'FUEL PIPE' }],
    })
    // Newest first; no draft, no void one, and no other currency.
    expect(starter.prices).toEqual([
      { document_id: 'new', line_id: 'b', unit_price: '₦45,000.00', line: 'STARTER 32A66 10101', document: 'QUO-0002', customer: 'Golden Sugar', date: '2026-09-01' },
      { document_id: 'old', line_id: 'a', unit_price: '₦40,000.00', line: '32A66-10101 – STARTER ASSY 24V', document: 'QUO-0001', customer: 'Flour Mills Plc', date: '2026-02-01' },
    ])
    expect(alternator.prices).toBe('never priced before')
    expect(pipe.prices).toMatchObject([{ document_id: 'saved_items', line_id: 'i', unit_price: '₦7,000.00' }])

    const made = ask('create_document', {
      type: 'quotation', customer_id: 'fmn', template: 'sikky', markup_percent: 50, file_ids: ['f1'],
      buyer_reference: 'PR 0099231', delivery_place: 'Apapa, Lagos',
      lines: [
        { part_number: '32A66-10101', description: 'STARTER ASSY 24V', quantity: 2, unit: 'PCS', price_from_document: 'old', price_from_line: 'a' },
        { part_number: '32A68-00401', description: 'ALTERNATOR', quantity: 1, unit: 'PCS' },
        { part_number: 'MD-332-1', description: 'FUEL PIPE', quantity: 6, unit: 'PCS', price_from_document: 'saved_items', price_from_line: 'i' },
      ],
    })
    // 2 × 60,000 and 6 × 10,500, by the app's own arithmetic.
    expect(made.total).toBe('₦183,000.00')
    expect(made.status).toContain('NOT saved')
    expect(made.notes).toEqual(['ALTERNATOR, 32A68-00401: no price, and none quoted before.', expect.stringContaining('no address for Flour Mills Plc. Ask')])
    const draft = draftFrom(last(), 'c')
    expect(draft).toMatchObject({ status: 'draft', issuedReference: null, customerId: 'fmn', templateId: 'sikky', terms: `${NOTE}\nYour reference: PR 0099231\nDelivery to: Apapa, Lagos` })
    expect(draft.lineItems.map((each) => [each.description, each.quantityMilli, each.unitPriceMinor])).toEqual([
      ['STARTER ASSY 24V, 32A66-10101', 2000, 6_000_000],
      ['ALTERNATOR, 32A68-00401', 1000, undefined],
      ['FUEL PIPE, MD-332-1', 6000, 1_050_000],
    ])
    expect(JSON.stringify(data)).toBe(before)
  })
})

describe('an item is called by a short name, whatever the model hands over', () => {
  const SPEC = 'PUMP UNIT CENTRIFUGAL;TYPE SEWAGE,CURRENT 16.5A,POTENTIAL 220VAC,PHASE QUANTITY SINGLE,FREQUENCY 50HZ,ENCLOSURE RATING IP68,OUTLET SIZE DN80,MANUFACTURER P/N X2200F'
  const called = (description: string, over: object = {}) => {
    hear(description)
    ask('create_document', { type: 'quotation', lines: [{ description, quantity: 1 }], ...over })
    return last().lines[0]?.description
  }
  it('cuts a specification, keeps every word when asked, and leaves what somebody typed alone', () => {
    expect(called(SPEC)).toBe('Sewage pump unit centrifugal 220VAC 16.5A, P/N X2200F')
    expect(called(SPEC, { full_wording: true })).toBe(SPEC)
    expect(called('Cable copper;TYPE FLEXIBLE,CORES 4,POTENTIAL 220VAC,COLOUR BLACK AND YELLOW STRIPES,metres')).toMatch(/, metres$/)
    const typed = 'Supply and installation of the new roof sheets on the back building, with labour'
    expect(called(typed)).toBe(typed)
    ask('add_line_items', { draft_id: last().id, lines: [{ description: SPEC, quantity: 1 }] })
    expect(last().lines[1]?.description).toBe('Sewage pump unit centrifugal 220VAC 16.5A, P/N X2200F')
  })
})

describe('the part number, and not the buyer’s store code (owner, 31 Dec 2026)', () => {
  const SHOE = 'BRAKE SHOE; APPLICATION FORKLIFT, SPECIFICATION WITHOUT PIN; P/N: 55X10-0042 Acme Corporation, SHOE & LINING ASSY PART NO. 55X10-0042 - GROUP 01.'
  const quote = (lines: object[], over: object = {}) => {
    const made = ask('create_document', { type: 'quotation', lines, ...over })
    return [last().lines.map(({ description }) => description), made] as const
  }
  it('is put right off the file, whichever of the two the model wrote, or neither', () => {
    give('f1', `1. S099881 | ${SHOE} | 8 pcs\n2. S099882 | TIRE, SOLID; COMMERCIAL SIZE 150/60-8, MATERIAL RUBBER; P/N: QQ/7001 Acme | 4 pcs`)
    const right = ['Brake shoe for forklift, P/N 55X10-0042', 'Solid tire 150/60-8, P/N QQ/7001']
    const other = { description: 'tire solid', part_number: 'S099882', quantity: 4 }
    for (const part_number of ['S099881', '55X10-0042']) expect(quote([{ description: 'brake shoe', part_number, quantity: 8 }, other], { file_ids: ['f1'] })[0]).toEqual(right)
    expect(quote([{ description: 'brake shoe', quantity: 8 }, other], { file_ids: ['f1'] })[0]).toEqual(right)
  })
  it('is told so of a request, and finds what was quoted by either', () => {
    data = { ...data, requests: [{ ...data.requests[0]!, lineItems: [{ description: SHOE, itemNumber: 'S099881', quantityMilli: 8000 }] }], documents: [...data.documents, document({ id: 'was', issuedReference: 'QUO-0009', issueDate: '2026-08-01', lineItems: [line('s', 'Brake shoe, S099881', 900_000)] })] }
    expect(ask('read_request', { request_id: 'r1' }).lines[0]).toMatchObject({ part_number: '55X10-0042', buyers_code: 'S099881' })
    const [names, made] = quote([{ description: 'Brake shoe', part_number: '55X10-0042', quantity: 8 }], { request_id: 'r1' })
    expect(names).toEqual(['Brake shoe for forklift, P/N 55X10-0042'])
    expect(JSON.stringify(made.notes)).toContain('QUO-0009')
  })
})

describe('nothing is made up (Rule #3)', () => {
  const quote = (over: object = {}, lines: object[] = [{ description: 'ALTERNATOR', quantity: 1 }]) => run('create_document', { type: 'quotation', lines, ...over })
  beforeEach(() => give('f1', RFQ))

  it('leaves a price blank that nobody gave, and says so', () => {
    const ran = quote({}, [{ description: 'ALTERNATOR', quantity: 1, unit_price: '95000' }])
    expect(last().lines[0]?.baseMinor).toBeUndefined()
    expect(ran.text).toContain('nobody gave the price 95000')
    expect(shownTotalOf(draftFrom(last(), 'c'))).toBeNull()
  })
  it('takes one the person said, however they said it', () => {
    hear('the alternator is 95k')
    quote({}, [{ description: 'ALTERNATOR', quantity: 1, unit_price: '95000.00' }])
    expect(last().lines[0]?.baseMinor).toBe(9_500_000)
  })
  it('is not taken in by a pointer to a price that is not there', () => {
    for (const [document_id, line_id] of [['old', 'b'], ['nowhere', 'a'], ['thought', 'c'], ['taken-back', 'd'], ['dollars', 'e'], ['saved_items', 'x']]) {
      quote({}, [{ description: 'STARTER', quantity: 1, price_from_document: document_id, price_from_line: line_id }])
      expect(last().lines[0]?.baseMinor, document_id).toBeUndefined()
    }
  })
  it('offers the last price of a part quoted before, without using it', () => {
    quote({}, [{ part_number: '32A66-10101', description: 'STARTER ASSY', quantity: 2 }])
    expect(last().lines[0]).toMatchObject({ offer: { unitPriceMinor: 4_500_000, reference: 'QUO-0002' } })
    expect(last().lines[0]?.baseMinor).toBeUndefined()
  })
  it.each([
    ['a part number', {}, [{ part_number: '32A66-10109', description: 'STARTER' }], '32A66-10109'],
    ['one hidden in the words', {}, [{ description: 'STARTER 32A66-10109' }], '32A66-10109'],
    ['a markup', { markup_percent: 35 }, undefined, '35%'],
    ['a discount', { discount_percent: 15 }, undefined, '15%'],
    ['a customer', { new_customer: { name: 'Dangote Ltd' } }, undefined, 'Dangote'],
    ['their reference', { buyer_reference: 'PR 77' }, undefined, 'PR 77'],
    ['a delivery time', { delivery_time: '9 weeks' }, undefined, '9'],
    ['how long it stands', { valid_days: 45 }, undefined, '45'],
    ['a file', { file_ids: ['f9'] }, undefined, 'f9'],
    ['a customer id', { customer_id: 'nobody' }, undefined, 'nobody'],
  ])('sends back %s nobody gave', (_what, over, lines, said) => {
    const ran = quote(over, lines)
    expect(ran.failed).toBe(true)
    expect(ran.text).toContain(said)
    expect(cards.size).toBe(0)
  })
  it('leaves off a telephone nobody gave, and makes it all the same', () => {
    const ran = quote({ new_customer: { name: 'FLOUR MILLS PLC (Apapa)', phone: '0803' } })
    expect(ran.text).toContain('left off')
    expect(last().newCustomer).toEqual({ name: 'FLOUR MILLS PLC (Apapa)', kind: 'company' })
  })
  it('asks for a quantity to be checked when nobody gave it', () => {
    quote({}, [{ description: 'ALTERNATOR' }, { description: 'FUEL PIPE', quantity: 17 }, { description: 'STARTER', quantity: 2 }])
    expect(last().lines.map((each) => each.quantityUnsure ?? false)).toEqual([true, true, false])
  })
  it('keeps a price in an email to what is on the document', () => {
    expect(run('draft_reply_email', { document_id: 'owed', subject: 'Yours', body: 'It is ₦90,000.00.' }).failed).toBe(true)
    expect(run('draft_reply_email', { document_id: 'owed', subject: 'INV-0001', body: 'It is ₦100,000.00.' }).failed).toBeUndefined()
  })
  it('knows somebody already in the book from a new name', () => {
    quote({ new_customer: { name: 'flour mills plc' } })
    expect(last()).toMatchObject({ customerId: 'fmn' })
    expect(last().newCustomer).toBeUndefined()
  })
})

describe('a document from nothing but what somebody said (owner, 28 Dec 2026)', () => {
  beforeEach(() => {
    data = { ...data, customers: [], documents: [], items: [], requests: [], orders: [] }
  })
  it('needs nobody and nothing to be in the records', () => {
    hear('create an invoice for Bola Ade Ventures at 7 Marina Road, Lagos, five oil filters at two thousand five hundred each and 2 fan belts at 1.2k, use the CK preset')
    const made = ask('create_document', {
      type: 'invoice', template: 'sikky', new_customer: { name: 'Bola Ade Ventures', address: '7 Marina Road, Lagos' },
      lines: [{ description: 'Oil filter', quantity: 5, unit_price: '2500' }, { description: 'Fan belt', quantity: 2, unit_price: '1200' }],
    })
    expect(made.total).toBe('₦14,900.00')
    expect(made.notes).toBeUndefined()
    expect(last()).toMatchObject({ type: 'invoice', templateId: 'sikky', newCustomer: { name: 'Bola Ade Ventures', address: '7 Marina Road, Lagos' } })
  })
  it('gives nobody else’s letterhead to a business that has none, whatever it is called', () => {
    const { letterhead: _none, ...other } = data.company!
    data = { ...data, company: { ...other, name: 'Sikky Equipments Limited' } }
    hear('quotation for Bola Ade, one sewage pump, Sikky preset')
    const given = { type: 'quotation', new_customer: { name: 'Bola Ade' }, lines: [{ description: 'Sewage pump', quantity: 1 }] }
    expect(run('create_document', { ...given, template: 'sikky' })).toMatchObject({ failed: true })
    ask('create_document', given)
    expect(run('set_terms', { draft_id: last().id, template: 'sikky' })).toMatchObject({ failed: true })
    expect(cards.size).toBe(1)
  })
  it('takes a name put where an id goes for the name it is', () => {
    hear('quotation for Bola Ade, one sewage pump')
    ask('create_document', { type: 'quotation', customer_id: 'Bola Ade', lines: [{ description: 'Sewage pump', quantity: 1 }] })
    expect(last().newCustomer?.name).toBe('Bola Ade')
  })
})

describe('the customer’s address is asked for (owner, 28 Dec 2026)', () => {
  const lines = [{ description: 'Sewage pump', quantity: 1 }]
  const notesOf = (of: { notes?: string[] }): string => (of.notes ?? []).join('\n')

  it('asks when there is none, takes the answer, and asks no more', () => {
    hear('quotation for Bola Ade, one sewage pump')
    expect(notesOf(ask('create_document', { type: 'quotation', new_customer: { name: 'Bola Ade' }, lines }))).toContain('no address for Bola Ade')
    expect(run('set_terms', { draft_id: last().id, customer_address: '9 Broad Street, Lagos' }), 'one nobody gave').toMatchObject({ failed: true })
    hear('9 Broad Street, Lagos')
    expect(notesOf(ask('set_terms', { draft_id: last().id, customer_address: '9 Broad Street, Lagos' }))).not.toContain('address')
    expect(last().customerAddress).toBe('9 Broad Street, Lagos')
    // Made again with a change: what was answered is not asked for twice.
    expect(notesOf(ask('create_document', { type: 'invoice', new_customer: { name: 'Bola Ade' }, lines, replaces_card: last().id }))).not.toContain('address')
    expect(last().customerAddress).toBe('9 Broad Street, Lagos')
  })
  it('does not ask for one it has, or on a delivery that says where', () => {
    hear('Bola Ade, 9 Broad Street, Lagos. one sewage pump')
    expect(notesOf(ask('create_document', { type: 'invoice', new_customer: { name: 'Bola Ade', address: '9 Broad Street, Lagos' }, lines }))).not.toContain('address')
    expect(notesOf(ask('create_document', { type: 'waybill', new_customer: { name: 'Bola Ade' }, delivery_place: '9 Broad Street, Lagos', lines }))).not.toContain('address')
  })
})

describe('changing what was shown', () => {
  beforeEach(() => {
    give('f1', RFQ)
    hear('add 50%, no make it 20%, and 10% off. Delivery 3 weeks, then 2 weeks. The pump is 1000')
    ask('create_document', { type: 'quotation', markup_percent: 50, file_ids: ['f1'], delivery_time: '3 weeks', lines: [{ description: 'STARTER', quantity: 1, price_from_document: 'old', price_from_line: 'a' }] })
  })
  it('puts a new markup in place of the old one, not on top of it', () => {
    expect(ask('apply_markup_or_discount', { draft_id: 'card_1', markup_percent: 20 }).total).toBe('₦48,000.00')
    expect(ask('apply_markup_or_discount', { draft_id: 'card_2', discount_percent: 10 }).total).toBe('₦43,200.00')
    expect(ask('apply_markup_or_discount', { draft_id: 'card_3', discount_percent: 0 }).total).toBe('₦48,000.00')
  })
  it('puts a term said again in place of the one before', () => {
    ask('set_terms', { draft_id: 'card_1', delivery_time: '2 weeks', vat_note: 'Not included' })
    expect(last().terms).toBe('Availability: in stock\nDelivery timeline: 2 weeks\nValidity of quote: 3 weeks\nVAT: Not included')
    expect(last().fileIds).toEqual(['f1'])
  })
  it('changes a saved draft, keeping what else its lines hold', () => {
    data = { ...data, documents: [...data.documents, document({ id: 'mine', status: 'draft', issuedReference: null, lineItems: [{ ...line('z', 'Hose', 1000), taxable: false, imageAssetId: 'pic' }] })] }
    ask('add_line_items', { draft_id: 'mine', lines: [{ description: 'Pump', quantity: 1, unit_price: '1000' }] })
    ask('apply_markup_or_discount', { draft_id: last().id, markup_percent: 50 })
    expect(draftFrom(last(), 'c')).toMatchObject({ id: 'mine', lineItems: [{ id: 'z', unitPriceMinor: 1500, taxable: false, imageAssetId: 'pic' }, { unitPriceMinor: 150_000 }] })
  })
  it('never changes one that has been issued: every tool shows a corrected copy instead', () => {
    const before = JSON.stringify(data)
    for (const [name, input] of [['add_line_items', { draft_id: 'old', lines: [{ description: 'Pump' }] }], ['apply_markup_or_discount', { draft_id: 'old', markup_percent: 50 }], ['set_terms', { draft_id: 'old', delivery_time: '3 weeks' }], ['change_document', { document_id: 'old', delivery_time: '3 weeks' }]] as const) {
      expect(ask(name, input).corrected_copy, name).toContain('QUO-0001 stays exactly as it is')
      expect(last().changes, name).toBeUndefined()
      expect(draftFrom(last(), 'c'), name).toMatchObject({ id: last().id, status: 'draft', issuedReference: null, frozenLabels: null, supersedesId: 'old', customerId: 'fmn' })
    }
    expect(JSON.stringify(data)).toBe(before)
  })
})

describe('the note on every quotation, and VAT (owner, 31 Dec 2026)', () => {
  const pump = { description: 'Pump', quantity: 2, unit_price: '9000' }
  const quote = (more: object = {}) => ask('create_document', { type: 'quotation', customer_id: 'fmn', lines: [pump], ...more })
  const says = (words: string): void => {
    asked = words
    hear(words)
  }
  beforeEach(() => says('quote Flour Mills 2 pumps at 9,000'))
  it('is on each one, and on nothing else they make', () => {
    quote()
    expect(last().terms).toBe(NOTE)
    ask('create_document', { type: 'invoice', customer_id: 'fmn', lines: [pump] })
    expect(last().terms).toBeUndefined()
  })
  it('is nobody else’s', () => {
    const { letterhead: _none, ...other } = data.company!
    data = { ...data, company: other }
    quote()
    expect(last().terms).toBeUndefined()
  })
  it('keeps VAT asked for in the note and out of the sum', () => {
    says('add 7.5% VAT')
    const made = quote({ vat_percent: 7.5 })
    expect(last().terms).toBe(NOTE)
    expect(last().taxRatePpm).toBe(0)
    expect(made.total).toBe('₦18,000.00')
    says('make the VAT 10%')
    const changed = ask('change_document', { document_id: last().id, vat_percent: 10 })
    expect(changed).toMatchObject({ total: '₦18,000.00', vat_in_the_total: '0%' })
    expect(changed.note_to_customer_now.at(-1)).toBe('Please add 10% VAT')
  })
  it('puts it in the sum when they plainly say so, and on a bill', () => {
    says('add 7.5% VAT to the total')
    expect(quote({ vat_percent: 7.5 }).total).toBe('₦19,350.00')
    says('bill Flour Mills 2 pumps at 9,000 with 7.5% VAT')
    expect(ask('create_document', { type: 'invoice', customer_id: 'fmn', lines: [pump], vat_percent: 7.5 }).total).toBe('₦19,350.00')
  })
  it.each([
    ['I want 7.5% VAT to just be on customer note, not on the calculation', false], ['don’t add VAT to the total', false], ["don't put VAT in the total", false], ['add 7.5% VAT', false],
    ['add VAT to the total', true], ['please calculate the VAT', true], ['include 7.5% VAT in the price', true],
  ])('reads %j', (words, wanted) => expect(wantsTaxInTotal(words)).toBe(wanted))
  it('says one thing once: a change takes the place of the line that said it', () => {
    quote()
    says('delivery 2 weeks, and it stands for 14 days')
    ask('change_document', { document_id: last().id, delivery_time: '2 weeks', valid_days: 14 })
    expect(last().terms).toBe('Availability: in stock\nDelivery timeline: 2 weeks\nValidity of quote: 2 weeks\nPlease add 7.5% VAT')
    ask('change_document', { document_id: last().id, take_off: ['vat_note', 'delivery_time'] })
    expect(last().terms).toBe('Availability: in stock\nValidity of quote: 2 weeks')
  })
})

describe('any document, changed by saying so (owner, 28 Dec 2026)', () => {
  const change = (document_id: string, input: object) => ask('change_document', { document_id, ...input })
  const refused = (document_id: string, input: object): string => {
    const shown = cards.size
    const ran = run('change_document', { document_id, ...input })
    expect(ran.failed, ran.text).toBe(true)
    expect(cards.size).toBe(shown)
    return ran.text
  }
  const put = (...more: DocumentRecord[]): void => void (data = { ...data, documents: [...data.documents, ...more] })
  const now = () => draftFrom(last(), 'c')
  const draft = (over: Partial<DocumentRecord> = {}) =>
    document({ id: 'mine', status: 'draft', issuedReference: null, customerId: 'fmn', lineItems: [line('x', 'Hose', 100_000), { ...line('y', 'Pump', 200_000), unit: 'pcs' }, line('z', 'Belt', 300_000)], ...over })

  it('changes, removes, moves and adds lines, by the numbers on the page', () => {
    put(draft())
    hear('make the pump 45,000 and 7 of them, call it Water pump, take off the hose, put the belt first, 10 percent more on it, and add 2 valves at 500')
    const made = change('mine', {
      change_lines: [{ line: 2, description: 'Water pump', quantity: 7, unit_price: '45000' }, { line: 3, move_to: 1, price_percent: 10 }],
      remove_lines: [1],
      add_lines: [{ description: 'Valve', quantity: 2, unit_price: '500' }],
    })
    expect(now().lineItems).toMatchObject([
      { id: 'z', description: 'Belt', unitPriceMinor: 330_000 },
      { id: 'y', description: 'Water pump', quantityMilli: 7000, unitPriceMinor: 4_500_000, unit: 'pcs' },
      { description: 'Valve', quantityMilli: 2000, unitPriceMinor: 50_000 },
    ])
    expect(made.lines_now).toEqual(['1. Belt: 1, ₦3,300.00 each', '2. Water pump: 7 pcs, ₦45,000.00 each', '3. Valve: 2, ₦500.00 each'])
    expect(made.total).toBe('₦319,300.00')
    expect(last().changes?.id).toBe('mine')
  })
  it('takes no figure nobody said', () => {
    put(draft())
    hear('make the pump cheaper')
    expect(refused('mine', { change_lines: [{ line: 2, unit_price: '1500' }] })).toContain('nobody said the price 1500')
    expect(refused('mine', { change_lines: [{ line: 2, price_percent: -15 }] })).toContain('-15%')
    expect(refused('mine', { change_lines: [{ line: 2, description: 'Pump X9000' }] })).toContain('X9000')
    expect(refused('mine', { change_lines: [{ line: 9, quantity: 1 }] })).toContain('it has 3')
    expect(refused('mine', { remove_lines: [1, 2, 3] })).toContain('nothing on it')
    expect(refused('mine', { driver: 'Musa' })).toContain('Only a delivery')
    expect(refused('mine', { addressed_to: '4 Nowhere Close' })).toContain('not an address')
    expect(refused('mine', {})).toContain('Say what to change')
    change('mine', { change_lines: [{ line: 2, quantity: 17 }] })
    expect(last().lines[1]?.quantityUnsure).toBe(true)
  })
  it('puts a price said for one line on it as it was said, whatever the markup on the rest', () => {
    hear('quote a pump at 1000 and a belt at 2000, add 50%. No, the pump is to be 1200. Then 20% on everything')
    ask('create_document', { type: 'quotation', markup_percent: 50, lines: [{ description: 'Pump', quantity: 1, unit_price: '1000' }, { description: 'Belt', quantity: 1, unit_price: '2000' }] })
    change(last().id, { change_lines: [{ line: 1, unit_price: '1200' }] })
    expect(now().lineItems.map((each) => each.unitPriceMinor)).toEqual([120_000, 300_000])
    ask('apply_markup_or_discount', { draft_id: last().id, markup_percent: 20 })
    expect(now().lineItems.map((each) => each.unitPriceMinor)).toEqual([144_000, 240_000])
  })
  it('changes who it is to, the days on it and its terms, and takes any of them off', () => {
    put(draft({ terms: 'Your reference: PR 1\nDelivery time: 3 weeks\nTIN NO: 111\nNo returns', validUntil: '2027-01-30', deliveryAddress: 'Flour Mills Plc\nApapa', discountRatePpm: 100_000 }))
    hear('it is for Golden Sugar, L.P.O. 778, TIN 222, dated 20 December, no discount')
    change('mine', { customer_id: 'gs', buyer_reference: '778', other_terms: ['TIN NO: 222'], issue_date: '2026-12-20', discount_percent: 0, take_off: ['valid_until', 'delivery_time'], take_off_terms: ['no returns'] })
    const after = now()
    expect(after).toMatchObject({ customerId: 'gs', issueDate: '2026-12-20', terms: 'Your reference: 778\nTIN NO: 222' })
    // Not the first customer's address under the second one's name.
    for (const gone of ['validUntil', 'deliveryAddress', 'discountRatePpm']) expect(after, gone).not.toHaveProperty(gone)
    change(last().id, { take_off: ['customer', 'all_terms'] })
    expect(now()).not.toHaveProperty('customerId')
    expect(now()).not.toHaveProperty('terms')
  })
  it('puts another address on this one alone, under their name on the letterhead', () => {
    data = { ...data, customers: data.customers.map((each) => (each.id === 'fmn' ? { ...each, address: '2 Old Dock Road, Apapa' } : each)) }
    put(draft())
    hear('send it to 5 Marina, Lagos instead')
    change('mine', { customer_address: '5 Marina, Lagos' })
    expect(now().deliveryAddress).toBe('The Procurement Manager\nFlour Mills Plc\n5 Marina,\nLagos')
    expect(last().customerAddress).toBeUndefined()
  })
  it('changes a waybill: driver, vehicle, where it goes and the days', () => {
    put(draft({ id: 'trip', type: 'waybill', driverName: 'Ali', vehicleNumber: 'KJA 1', lineItems: [line('x', 'Hose')] }))
    hear('the driver is Musa Bello, vehicle LSR 482 XB, going to Apapa Wharf, 6 hoses')
    change('trip', { driver: 'Musa Bello', vehicle: 'LSR 482 XB', delivery_place: 'Apapa Wharf', expected_date: '2026-12-29', change_lines: [{ line: 1, quantity: 6 }] })
    expect(now()).toMatchObject({ type: 'waybill', driverName: 'Musa Bello', vehicleNumber: 'LSR 482 XB', deliveryAddress: 'Apapa Wharf', expectedDate: '2026-12-29', lineItems: [{ quantityMilli: 6000 }] })
    expect(refused('trip', { change_lines: [{ line: 1, unit_price: '6' }] })).toContain('no prices')
    change(last().id, { take_off: ['driver', 'delivery_place'] })
    expect(now()).not.toHaveProperty('driverName')
    expect(now()).not.toHaveProperty('deliveryAddress')
  })
  it('is found by its number however it is said, and read with its line numbers', () => {
    expect(ask('read_document', { document_id: 'inv 1' })).toMatchObject({ number: 'INV-0001', lines: [{ line: 1, description: 'Pump' }] })
    expect(ask('search_records', { query: '1', document_type: 'invoice' }).rows[0]).toMatchObject({ number: 'INV-0001' })
    expect(ask('search_records', { document_type: 'quotation' }).rows[0]).toMatchObject({ document_id: 'dollars' })
    expect(run('read_document', { document_id: '1' }).text, 'a quotation and an invoice').toContain('More than one')
  })

  describe('one that has been issued', () => {
    const invoice = (over: Partial<DocumentRecord> = {}) =>
      document({ id: 'bill', type: 'invoice', customerId: 'fmn', issuedReference: 'INV-0007', totalMinor: 100_000, convertedFromId: 'old', dueDate: '2027-01-10', taxRatePpm: 75_000, lineItems: [line('x', 'Hose', 100_000)], ...over })

    it('is copied with what is wrong put right, and the old one is to be cancelled first', () => {
      put(invoice())
      hear('the hose on invoice 7 should be 900')
      const made = change('INV-7', { change_lines: [{ line: 1, unit_price: '900' }] })
      expect(made).toMatchObject({ old_document_id: 'bill', corrected_copy: expect.stringContaining('cancel the old one before') })
      expect(now()).toMatchObject({ status: 'draft', issuedReference: null, supersedesId: 'bill', convertedFromId: 'old', dueDate: '2027-01-10', issueDate: '2026-12-25', taxRatePpm: 75_000, lineItems: [{ id: 'x', unitPriceMinor: 90_000 }] })
    })
    it('is not made twice: the copy already begun is the one that is changed', () => {
      put(invoice(), invoice({ id: 'again', status: 'draft', issuedReference: null, supersedesId: 'bill' }))
      change('bill', { take_off: ['due_date'] })
      expect(last().changes?.id).toBe('again')
      data = { ...data, documents: data.documents.map((each) => (each.id === 'again' ? { ...each, status: 'issued', issuedReference: 'INV-0008' } : each)) }
      expect(refused('bill', { take_off: ['due_date'] })).toContain('replaced by INV-0008')
    })
    it('is not asked for twice when money has come in, or part was credited, or nobody can say', () => {
      expect(refused('owed', { take_off: ['due_date'] })).toContain('Money has been received')
      put(invoice())
      const { creditNotes, missing } = data
      data = { ...data, creditNotes: [{ id: 'n', invoiceId: 'bill' }] as never }
      expect(refused('bill', { take_off: ['due_date'] })).toContain('credited')
      data = { ...data, creditNotes, missing: ['payments'] }
      expect(refused('bill', { take_off: ['due_date'] })).toContain('could not be loaded')
      data = { ...data, missing }
      put(invoice({ id: 'rest', issuedReference: 'INV-0009', billsBalanceOfId: 'owed' }))
      expect(refused('rest', { take_off: ['due_date'] })).toContain('rest of the money')
    })
    it('stands when it has been signed for', () => {
      put(invoice({ id: 'signed', type: 'waybill', status: 'delivered', issuedReference: 'WAY-0004' }))
      expect(refused('signed', { take_off: ['driver'] })).toContain('signed for')
    })
    it('keeps the money, the customer and the day on a receipt', () => {
      put(invoice({ id: 'paper', type: 'receipt', customerId: 'gs', issuedReference: 'RCT-0001', paymentId: 'p', linkedInvoiceId: 'owed', balanceAfterMinor: 6_000_000, issueDate: '2026-12-10' }))
      hear('receipt 1 should say 500, for Flour Mills, delivered to 5 Marina, Lagos, 10% off')
      for (const input of [{ change_lines: [{ line: 1, unit_price: '500' }] }, { customer_id: 'fmn' }, { issue_date: '2026-12-11' }, { discount_percent: 10 }]) expect(refused('paper', input)).toContain('comes from a payment')
      expect(change('paper', { change_lines: [{ line: 1, description: 'Rubber hose' }], addressed_to: '5 Marina, Lagos' }).corrected_copy).toContain('cancel the old one')
      expect(now()).toMatchObject({ paymentId: 'p', linkedInvoiceId: 'owed', balanceAfterMinor: 6_000_000, issueDate: '2026-12-10', lineItems: [{ description: 'Rubber hose', unitPriceMinor: 100_000 }] })
    })
  })
})

describe('questions about the business', () => {
  it('finds a part on every kind of record, however it is typed', () => {
    const { rows } = ask('search_records', { query: '32a66 10101' })
    expect(rows.map((row: { document_id: string }) => row.document_id)).toEqual(['dollars', 'taken-back', 'thought', 'new', 'old'])
    expect(ask('search_records', { query: '37540-02100' }).rows).toMatchObject([{ request_id: 'r1', number: 'REQ-0001', from: 'Golden Sugar' }])
  })
  it('finds everything for somebody, in a year, and words that are not together', () => {
    const { rows } = ask('search_records', { query: 'Golden Sugar', from: '2026-01-01', to: '2026-12-31' })
    expect(rows.map((row: { number: string }) => row.number)).toEqual(['REQ-0001', 'INV-0001', 'QUO-0002'])
    expect(ask('search_records', { query: 'golden starter' }).rows).toMatchObject([{ number: 'QUO-0002' }])
    expect(ask('search_records', { query: 'golden sugar', from: '2027-01-01' }).found).toBe(0)
  })
  it('says what has not been delivered, from the waybills, and why', () => {
    const goods = (quantity: number) => ({ id: 'x', description: 'Alternator', quantityMilli: quantity * 1000, unitPriceMinor: 100, taxable: true })
    data = {
      ...data,
      documents: [
        document({ id: 'order', type: 'invoice', customerId: 'gs', issuedReference: 'INV-0009', issueDate: '2026-10-01', lineItems: [goods(5)], deliveryNotes: { x: 'Waiting on Kano' } }),
        document({ id: 'trip', type: 'waybill', customerId: 'gs', issuedReference: 'WAY-0001', convertedFromId: 'order', lineItems: [goods(4)] }),
        document({ id: 'done', type: 'invoice', customerId: 'fmn', issuedReference: 'INV-0008', lineItems: [goods(1)] }),
        document({ id: 'all', type: 'waybill', customerId: 'fmn', issuedReference: 'WAY-0002', convertedFromId: 'done', lineItems: [goods(1)] }),
      ],
    } as AppData
    const answer = ask('get_deliveries', {})
    expect(answer).toMatchObject({
      orders_with_goods_still_owed: 1,
      orders: [{ number: 'INV-0009', customer: 'Golden Sugar', state: 'partly delivered', lines: [{ ordered: 5, delivered: 4, still_to_go: 1, why_not_yet: 'Waiting on Kano' }], deliveries: [{ number: 'WAY-0001', signed_for: false }] }],
    })
    expect(answer.orders).toHaveLength(1)
    expect(JSON.stringify(answer)).not.toMatch(/₦|price|total/)
    expect(ask('get_deliveries', { customer_id: 'fmn' })).toMatchObject({ orders_with_goods_still_owed: 0, orders: [{ state: 'delivered' }] })
    expect(run('get_deliveries', { customer_id: 'nobody' }).failed).toBe(true)
  })
  it('says who owes, and what came in', () => {
    const answer = ask('get_money', {})
    expect(answer).toMatchObject({
      outstanding: ['₦60,000.00'],
      by_customer: [{ customer: 'Golden Sugar', owes: ['₦60,000.00'] }],
      by_document: [{ number: 'INV-0001', still_owed: '₦60,000.00' }],
      received: { from: '2026-12-01', to: '2026-12-25', amounts: ['₦40,000.00'] },
    })
    expect(ask('get_money', { from: '2026-11-01', to: '2026-11-30' }).received.amounts).toEqual([])
    expect(ask('get_customer', { customer_id: 'gs' }).balances).toEqual([{ billed: '₦100,000.00', paid: '₦40,000.00', owes: '₦60,000.00' }])
  })
  it('may use a price in a request once it has read it', () => {
    const quote = () => run('create_document', { type: 'quotation', request_id: 'r1', lines: [{ part_number: '37540-02100', description: 'OIL FILTER', quantity: 4, unit_price: '12500' }] })
    // The part number is a real one, off the records. The price is nobody's until it has been read.
    quote()
    expect(last().lines[0]?.baseMinor).toBeUndefined()
    ask('read_request', { request_id: 'r1' })
    quote()
    expect(last().lines[0]?.baseMinor).toBe(1_250_000)
  })
})

describe('what it is sent', () => {
  it('has something behind every tool, and nothing more', () => {
    for (const { name } of TOOLS) expect(run(name, { nonsense: 1 }).text, name).toContain('input.')
    expect(run('delete_document', { document_id: 'old' })).toEqual({ text: 'There is no tool called delete_document.', failed: true })
    expect(run('toString', {}).failed).toBe(true)
  })
  it('is checked before anything is run', () => {
    expect(run('create_document', { type: 'poem', lines: [] }).text).toContain('must be one of')
    expect(run('create_document', { type: 'quotation', lines: [{ description: 'x', quantity: 'two or so' }] }).text).toBe('input.lines[0].quantity must be a number')
    expect(run('create_document', { type: 'quotation', lines: [{ description: 'x', total: 4 }] }).text).toContain('not something this takes')
  })
})

describe('when part of the records could not be read', () => {
  it.each([
    ['get_money', {}, 'payments'],
    ['get_customer', { customer_id: 'gs' }, 'creditNotes'],
    ['find_past_prices', { parts: [{ part_number: '32A66-10101' }] }, 'documents'],
    ['list_saved_items', {}, 'items'],
  ] as const)('%s says so instead of answering', (tool, input, part) => {
    data = { ...data, missing: [part] }
    const ran = run(tool, input)
    expect(ran.failed).toBe(true)
    expect(ran.text).toContain(part)
  })

  it('answers what it can, and says that it may not be everything', () => {
    data = { ...data, missing: ['requests'], requests: [] }
    const ran = run('search_records', { query: 'Golden' })
    expect(ran.failed).toBeUndefined()
    expect(ran.text).toContain('Not everything could be loaded (requests)')
  })
})

describe('keeping a contact', () => {
  it('keeps what was said of somebody, leaves off what was not, and says what came of it', async () => {
    hear('save Bola Ade, 0803 222 1111, he buys for Lekki Farms')
    const kept = run('add_customer', { name: 'Lekki Farms', kind: 'company', phone: '0803 222 1111', email: 'bola@made.up', contact_person: 'Bola Ade' })
    expect(await kept.later).toBe('Contact saved')
    expect(contacts).toEqual([[{ company: 'Lekki Farms', phone: '0803 222 1111', role: 'Bola Ade' }, undefined]])
  })
  it('is not made again beside somebody of nearly the same name', async () => {
    hear('add 0803 222 1111 for Flour Mills')
    const refused = run('add_customer', { name: 'Flour Mills', phone: '0803 222 1111' })
    expect(refused).toMatchObject({ failed: true, text: expect.stringContaining('customer_id fmn') })
    expect(contacts).toEqual([])
    await run('add_customer', { name: 'Flour Mills', phone: '0803 222 1111', customer_id: 'fmn' }).later
    expect(contacts).toEqual([[{ company: 'Flour Mills', phone: '0803 222 1111' }, 'fmn']])
    expect(run('add_customer', { name: 'Flour Mills', is_new: true }).failed).toBeUndefined()
  })
})

/** AN INVOICE FOR A PURCHASE ORDER comes to what the order comes to (owner, 30 Dec 2026). */
describe('an invoice for a purchase order', () => {
  const PO = (total: string): string => `KANO FEEDS LIMITED
4 Mill Road, Bompai, Kano
Tel: 08030000000
PURCHASE ORDER
PO No: 4500012345
Vendor: Sikky Ventures, 9 Creek Road, Apapa
1 77A10-20301 TRANSMISSION CONTROL VALVE 1 PC 3,000,000.00 3,000,000.00
Subtotal 3,000,000.00
VAT 7.5% 225,000.00
Withholding Tax 2% 60,000.00
Total ${total}`
  const LINES = [{ part_number: '77A10-20301', description: 'Transmission control valve', quantity: 1, unit_price: '3000000.00' }]
  const order = (text: string, more: object = {}) => ({ id: 'po', companyId: 'c', number: 'REQ-0009', receivedAt: '2026-12-22', changedAt: '2026-12-22', lineItems: [], pages: [{ id: 'pp', text, order: {}, addedAt: '' }], ...more })
  const have = (text = PO('3,165,000.00'), more: object = {}): void => { data = { ...data, orders: [order(text, more)] } as unknown as AppData }
  const total = () => shownTotalOf(draftFrom(last(), ''))?.minor

  it.each([
    ['by its id', { request_id: 'po' }],
    ['by its number', { buyer_reference: '4500012345' }],
    ['as the one just opened', {}],
  ])('named %s, has its VAT, its withholding tax, its number and its address', (_how, named) => {
    have()
    ask('read_request', { request_id: 'po' })
    const made = ask('create_document', { type: 'invoice', new_customer: { name: 'Kano Feeds Limited' }, lines: LINES, ...named })
    expect(made.total).toContain('3,165,000.00')
    expect(last()).toMatchObject({ requestId: 'po', taxRatePpm: 75_000, whtRatePpm: 20_000, orderTotalMinor: 316_500_000, customerAddress: '4 Mill Road, Bompai, Kano' })
    expect(last().terms).toContain('4500012345')
    expect(made.notes.join(' ')).not.toContain('There is no address')
  })
  it('is made out to whoever ordered, where the model named nobody', () => {
    have(PO('3,165,000.00').replace('Withholding Tax 2% 60,000.00', 'WHT -60,000.00'))
    data = { ...data, company: { ...data.company, name: 'Sikky Venture Limited' } } as AppData
    ask('read_request', { request_id: 'po' })
    ask('create_document', { type: 'invoice', request_id: 'po', lines: LINES })
    expect(last()).toMatchObject({ newCustomer: { name: 'KANO FEEDS LIMITED' }, whtRatePpm: 20_000, customerAddress: '4 Mill Road, Bompai, Kano' })
    expect(total()).toBe(316_500_000)
  })
  it('is the same where the model put the tax on as goods, or left the price out', () => {
    have()
    ask('read_request', { request_id: 'po' })
    ask('create_document', { type: 'invoice', request_id: 'po', new_customer: { name: 'Kano Feeds Limited' }, lines: [...LINES, { description: 'VAT 7.5%', quantity: 1, unit_price: '225000.00' }] })
    expect(total()).toBe(316_500_000)
    ask('create_document', { type: 'invoice', request_id: 'po', new_customer: { name: 'Kano Feeds Limited' }, lines: [{ part_number: '77A10-20301', description: 'Transmission control valve', quantity: 1 }] })
    expect(total()).toBe(316_500_000)
  })
  it('puts its address on this one alone for somebody who has another', () => {
    have(undefined, { customerId: 'gs' })
    data = { ...data, customers: [{ id: 'gs', companyId: 'c', kind: 'company', name: 'Kano Feeds Limited', address: '1 Old Road, Jos', labels: [] }] } as AppData
    ask('read_request', { request_id: 'po' })
    ask('create_document', { type: 'invoice', request_id: 'po', lines: LINES })
    expect(last()).toMatchObject({ customerId: 'gs', deliveryAddress: expect.stringContaining('4 Mill Road') })
    expect(last().customerAddress).toBeUndefined()
  })
  it('puts nothing on where the sum is not the order’s, and says both', () => {
    have(PO('3,170,000.00'))
    ask('read_request', { request_id: 'po' })
    const made = ask('create_document', { type: 'invoice', request_id: 'po', new_customer: { name: 'Kano Feeds Limited' }, lines: LINES })
    expect(made.notes.join(' ')).toContain('3,170,000.00')
    expect(last().taxRatePpm).toBeUndefined()
    expect(last().orderTotalMinor).toBe(317_000_000)
  })
  it('is not put on a bill for something else', () => {
    have()
    ask('read_request', { request_id: 'po' })
    hear('invoice for Okoro, 5 cement at 9,000')
    ask('create_document', { type: 'invoice', new_customer: { name: 'Okoro' }, lines: [{ description: 'cement', quantity: 5, unit_price: '9000' }] })
    expect(last()).not.toHaveProperty('orderTotalMinor')
    expect(last().requestId).toBeUndefined()
    // The same customer, and other goods.
    hear('and one for Kano Feeds Limited, 5 cement at 9,000')
    ask('create_document', { type: 'invoice', new_customer: { name: 'Kano Feeds Limited' }, lines: [{ description: 'cement', quantity: 5, unit_price: '9000' }] })
    expect(last()).not.toHaveProperty('orderTotalMinor')
  })
  it('VAT and withholding tax can be put on and taken off by saying so, and only one that was said', () => {
    hear('invoice for Okoro, 5 cement at 9,000, VAT 7.5%')
    ask('create_document', { type: 'invoice', new_customer: { name: 'Okoro' }, lines: [{ description: 'cement', quantity: 5, unit_price: '9000' }], vat_percent: 7.5 })
    expect(total()).toBe(4_837_500)
    const { id } = last()
    expect(run('change_document', { document_id: id, withholding_percent: 6 }).failed).toBe(true)
    ask('change_document', { document_id: id, vat_percent: 0 })
    expect(total()).toBe(4_500_000)
  })
})

it('counts one purchase order as one, however many papers it wants and however often it was put in, and never with the requests', () => {
  const put = (id: string, text: string, order?: object) => ({ id, companyId: 'c', number: `REQ-000${id}`, receivedAt: '2026-12-30', changedAt: '2026-12-30T09:00:00Z', lineItems: [], pages: [{ id: `p${id}`, text, addedAt: '', ...(order === undefined ? {} : { order }) }] })
  const requests = ['2', '3', '4', '5', '6', '7'].map((id) => put(id, 'Kindly quote'))
  const orders = [put('8', 'PO No: 4500012345', {}), put('9', 'PURCHASE ORDER No. 4500012345', {})]
  data = { ...data, documents: [], requests, orders } as unknown as AppData
  const said = ask('get_jobs', {})
  expect(said).toMatchObject({ purchase_orders_to_finish: { how_many: 1, each: [{ number: 'PO 4500012345', wants: ['No invoice yet', 'No waybill yet'] }] }, requests_to_quote: { how_many: 6 } })
  expect(said.requests_to_quote.each).toHaveLength(6)
})
