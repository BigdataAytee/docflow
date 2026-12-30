/** THE JOBS STILL TO BE DONE, on Home, on the order, and one tap from done (owner, 29 Dec 2026). */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createMemoryRepositories, type MemoryState } from '../data/repositories/memory/store'
import type { DocumentRecord } from '../data/repositories'
import type { RequestRecord } from '../domain/requests/types'
import { shownTotalOf } from './derive'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

const request = (id: string, more: Partial<RequestRecord> = {}): RequestRecord => ({
  id, companyId: DEV_COMPANY_ID, number: `REQ-000${id}`, receivedAt: '2026-12-01', changedAt: '2026-12-01T09:00:00Z', buyerName: 'Okoro & Sons', lineItems: [],
  pages: [{ id: `pg_${id}`, text: 'Hose', called: true, addedAt: '2026-12-01T09:00:00Z' }], ...more,
})
const LINES = [{ id: 'l1', description: 'Hydraulic hose', quantityMilli: 12_000, unitPriceMinor: 4_500_00, taxable: false }]
const QUOTE: DocumentRecord = {
  id: 'q1', companyId: DEV_COMPANY_ID, type: 'quotation', status: 'issued', currency: 'NGN', lineItems: LINES, issueDate: '2026-12-01', issuedReference: 'QUO-0007', customerId: 'cus_1',
  frozenLabels: { printedTitle: 'QUOTATION', partyLabel: 'To', signatureCaption: 'Signature', language: 'en' }, totalMinor: 54_000_00,
}
const ORDER = request('2', { buyerName: '', pages: [{ id: 'pg_2', text: 'PO No: 4500012345\nRef RFQ 0080743', order: {}, addedAt: '' }] })
const ASKED = request('1', { buyerReference: 'RFQ 0080743', quotationId: 'q1', customerId: 'cus_1' })

function open(path: string, requests: RequestRecord[], documents: DocumentRecord[] = []): MemoryState {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'cus_1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Okoro & Sons', labels: [] })
  state.requests.push(...requests)
  state.documents.push(...documents)
  render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return state
}
const badge = () => document.querySelector('[data-jobs-count]')?.textContent

describe('Home', () => {
  it('says how many jobs there are, on the menu too, and goes to each', async () => {
    const user = userEvent.setup()
    open('/', [ASKED, ORDER, request('3'), request('4')], [QUOTE])
    const card = await screen.findByRole('region', { name: 'Jobs to do' })
    expect(within(card).getByRole('heading', { name: '4 jobs to do' })).toBeInTheDocument()
    expect(badge()).toBe('4')
    // One of each kind, before two of any.
    expect(within(card).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringContaining('No invoice yet'), expect.stringContaining('No waybill yet'), expect.stringContaining('Not quoted yet'),
    ])
    await user.click(within(card).getByRole('button', { name: 'PO 4500012345: No invoice yet' }))
    expect(await screen.findByRole('heading', { name: 'PO 4500012345' })).toBeInTheDocument()
  })
  it('does not let a week of orders hide the first request', async () => {
    const more = ['5', '6', '7'].map((id) => request(id, { pages: [{ id: `pg_${id}`, text: `PO No: 450009999${id}`, order: {}, addedAt: '' }] }))
    open('/', [...more, request('3')])
    const card = await screen.findByRole('region', { name: 'Jobs to do' })
    expect(within(card).getAllByRole('listitem').map((row) => /No invoice|No waybill|Not quoted/.exec(row.textContent ?? '')?.[0])).toEqual(['No invoice', 'No waybill', 'Not quoted'])
    await userEvent.setup().click(within(card).getByRole('button', { name: 'See all 7' }))
    expect(await screen.findByRole('region', { name: 'Requests to quote' })).toBeInTheDocument()
  })
  it('says nothing where nothing is waiting', async () => {
    open('/', [])
    await screen.findByRole('searchbox')
    expect(screen.queryByRole('region', { name: 'Jobs to do' })).toBeNull()
    expect(badge()).toBeUndefined()
  })
})

describe('on the order', () => {
  it('its invoice is made from the quotation, priced, with its number on, and once', async () => {
    const user = userEvent.setup()
    const state = open('/requests/2', [ASKED, ORDER], [QUOTE])
    await user.click(await screen.findByRole('button', { name: 'Make invoice' }))
    await waitFor(() => expect(state.requests.find(({ id }) => id === '2')?.quotationId).toBeDefined())
    const made = state.documents.filter(({ type }) => type === 'invoice')
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ status: 'draft', convertedFromId: 'q1', customerId: 'cus_1', terms: 'Your reference: PO 4500012345', lineItems: [{ quantityMilli: 12_000, unitPriceMinor: 4_500_00 }] })
    expect(state.requests.find(({ id }) => id === '2')?.quotationId).toBe(made[0]?.id)
  })
  it('without a quotation it is made of what was ordered, and has no prices', async () => {
    const user = userEvent.setup()
    const state = open('/requests/2', [{ ...ORDER, lineItems: [{ description: 'Hydraulic hose', quantityMilli: 12_000 }] }])
    const card = await screen.findByRole('region', { name: 'Jobs to do' })
    expect(within(card).getByText('The invoice comes first')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Make waybill' })).toBeNull()
    await user.click(within(card).getByRole('button', { name: 'Make invoice' }))
    await waitFor(() => expect(state.documents).toHaveLength(1))
    expect(state.documents[0]?.lineItems[0]).toMatchObject({ description: 'Hydraulic hose', quantityMilli: 12_000 })
    expect(state.documents[0]?.lineItems[0]?.unitPriceMinor).toBeUndefined()
  })
  const PRICED = `OKORO & SONS\n4 Mill Road, Kano\nPO No: 4500012345\nRef RFQ 0080743\n1 HYDRAULIC HOSE 12 PCS 4,000.00 48,000.00\nVAT 7.5% 3,600.00\nWHT 2% 960.00\nTotal 50,640.00`
  it.each([['with a quotation at another price', [QUOTE]], ['without one', []]])('is billed what the order says it comes to, %s', async (_how, documents) => {
    const user = userEvent.setup()
    const state = open('/requests/2', [ASKED, { ...ORDER, buyerName: 'Okoro & Sons', pages: [{ id: 'pg_2', text: PRICED, order: {}, addedAt: '' }] }], documents)
    await user.click(await screen.findByRole('button', { name: 'Make invoice' }))
    await waitFor(() => expect(state.documents.some(({ type }) => type === 'invoice')).toBe(true))
    const made = state.documents.find(({ type }) => type === 'invoice')
    expect(made).toMatchObject({ customerId: 'cus_1', taxRatePpm: 75_000, whtRatePpm: 20_000, deliveryAddress: '4 Mill Road, Kano', lineItems: [{ quantityMilli: 12_000, unitPriceMinor: 4_000_00 }] })
    expect(made === undefined ? null : shownTotalOf(made)?.minor).toBe(50_640_00)
  })
  it('says so in the draft where it does not come to the same', async () => {
    const user = userEvent.setup()
    open('/requests/2', [ASKED, { ...ORDER, pages: [{ id: 'pg_2', text: `${ORDER.pages[0]?.text ?? ''}\nLevy 7.00\nTotal 99,000.00`, order: {}, addedAt: '' }] }], [QUOTE])
    await user.click(await screen.findByRole('button', { name: 'Make invoice' }))
    expect(await screen.findByText(/The purchase order comes to .*99,000\.00/)).toBeInTheDocument()
  })
  it('the waybill is one tap too', async () => {
    const user = userEvent.setup()
    const state = open('/requests/2', [ASKED, ORDER], [QUOTE])
    await user.click(await screen.findByRole('button', { name: 'Make waybill' }))
    await waitFor(() => expect(state.documents.some(({ type, convertedFromId }) => type === 'waybill' && convertedFromId === 'q1')).toBe(true))
  })
  it('stops asking when somebody says it is done, and asks again', async () => {
    const user = userEvent.setup()
    open('/requests/2', [ASKED, ORDER], [QUOTE])
    await user.click(await screen.findByRole('button', { name: 'It is already done' }))
    await user.click(await screen.findByRole('button', { name: 'It is not done' }))
    expect(await screen.findByRole('button', { name: 'Make invoice' })).toBeInTheDocument()
  })
})

it('the list says what an order wants', async () => {
  open('/requests?tab=po', [ASKED, ORDER], [QUOTE])
  expect(await screen.findByText('No invoice yet')).toBeInTheDocument()
})

it('an invoice names the order it is for', async () => {
  const bill: DocumentRecord = { ...QUOTE, id: 'i1', type: 'invoice', issuedReference: 'INV-0009', convertedFromId: 'q1' }
  open('/doc/i1', [ASKED, ORDER], [QUOTE, bill])
  expect(await screen.findByRole('button', { name: 'PO 4500012345' })).toBeInTheDocument()
})

it('every job is on its own screen, each with what does it', async () => {
  const user = userEvent.setup()
  const state = open('/jobs', [ASKED, ORDER, request('3', { lineItems: [{ description: 'Hose', quantityMilli: 1_000 }] })], [QUOTE])
  for (const name of ['Invoices to make', 'Waybills to make', 'Requests to quote']) expect(await screen.findByRole('region', { name })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Make quotation: REQ-0003' }))
  await waitFor(() => expect(state.requests.find(({ id }) => id === '3')?.quotationId).toBeDefined())
})
