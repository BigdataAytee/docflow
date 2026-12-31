/** The conversation of 29 Dec 2026, 18:34: a purchase order asked for, and its part's price looked up online. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Assistant, AssistantAnswer } from '../../data/assistant'
import { createMemoryRepositories } from '../../data/repositories'
import { App } from '../App'
import { DEV_COMPANY_ID, devState } from '../seed'
import { forgetChat } from './chat'
import { connectAssistant } from './connect'

const PART = '77A10-20301'
const ask = vi.fn<Assistant['ask']>()
const READY = { on: true, owner: true, spent: 0, limit: 10_000 }
const answer = (text: string, ...calls: (readonly [string, object])[]): AssistantAnswer => ({
  content: [...(text === '' ? [] : [{ type: 'text', text }]), ...calls.map(([name, input], at) => ({ type: 'tool_use', id: `t${at}`, name, input }))],
  more: calls.length > 0, spent: 1, limit: 10_000,
})
const record = (id: string, of: string, order: boolean) => ({
  id, companyId: DEV_COMPANY_ID, number: `REQ-000${id}`, buyerName: 'Kano Feeds Ltd', buyerReference: of, receivedAt: `2026-12-2${id}T09:00:00Z`, changedAt: '2026-12-28T09:00:00Z',
  lineItems: [{ description: 'Valve, transmission control', itemNumber: PART, quantityMilli: 1000 }],
  pages: [{ id: `p${id}`, text: `PURCHASE ORDER ${of}\n1 ${PART} Valve 1 pc`, called: true, ...(order ? { order: {} } : {}), addedAt: '' }],
})
const web = vi.fn()
let state: ReturnType<typeof devState>
let status = 200
const PAGES = [
  { url: 'https://dear.example/valve', title: `Valve ${PART}`, content: 'Price $400.00 Add to cart' },
  { url: 'https://cheap.example/valve', title: `Valve ${PART}`, content: 'R$580.00' },
  { url: 'https://other.example/valve', title: 'Some other valve 99B10-00001', content: '$1.00' },
]
beforeEach(() => {
  cleanup()
  localStorage.clear()
  forgetChat()
  ask.mockReset()
  web.mockReset()
  status = 200
  vi.stubGlobal('fetch', async (address: string, how?: RequestInit) => {
    if (address.includes('er-api')) return Response.json({ time_last_update_unix: 1_798_502_551, rates: { USD: 1, NGN: 1400, BRL: 5.6 } })
    web(address, how)
    return Response.json({ results: PAGES }, { status })
  })
  connectAssistant(null)
  connectAssistant({ ask, standing: async () => READY, turn: async () => READY, tell: async () => READY, learn: async () => READY, contact: () => Promise.reject(new Error('no')), log: async () => undefined, latest: async () => [] })
  state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures', phone: '0809 111 2222' }
  state.requests = [record('1', '4500099', true), record('2', '4500100', true), record('3', 'RFQ 7', false)] as never
  render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath="/assistant" />)
})
afterEach(() => {
  vi.unstubAllGlobals()
  forgetChat()
  connectAssistant(null)
})
async function say(text: string): Promise<void> {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Ask anything' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
const lastSent = (): string => JSON.stringify(ask.mock.calls.at(-1)?.[0].at(-1))
const search = (part = PART) => answer('', ['search_prices', { parts: [{ part_number: part, description: 'Valve for Kano Feeds Ltd forklift' }] }])

it('a bill made for an order is linked to it, and is asked for no more', async () => {
  const [, order] = state.requests
  state.requests[1] = { ...order, pages: [{ ...order?.pages[0], text: `KANO FEEDS LTD\n4 Mill Road, Kano\nPURCHASE ORDER 4500100\n1 ${PART} Valve 1 pc 3,000,000.00 3,000,000.00\nVAT 7.5% 225,000.00\nWHT 2% 60,000.00\nTotal 3,165,000.00` }] } as never
  cleanup()
  forgetChat()
  render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath="/assistant" />)
  ask
    .mockResolvedValueOnce(answer('', ['create_document', { type: 'invoice', request_id: '2', new_customer: { name: 'Kano Feeds Ltd' }, lines: [{ part_number: PART, description: 'Valve', quantity: 1, unit_price: '3000000' }] }]))
    .mockResolvedValueOnce(answer('There it is.'))
  await say('make the invoice for PO 4500100')
  // The rates are on the card, to be put right by hand: 7.5 is typed a key at a time.
  const vat = await screen.findByRole('textbox', { name: 'VAT %' })
  expect(vat).toHaveProperty('value', '7.5')
  expect(screen.getByRole('textbox', { name: 'Withholding tax %' })).toHaveProperty('value', '2')
  for (const typed of ['', '7', '7.']) fireEvent.change(vat, { target: { value: typed } })
  expect(vat).toHaveProperty('value', '7.')
  expect(screen.getByText(/The purchase order comes to ₦3,165,000.00/)).toBeDefined()
  fireEvent.change(vat, { target: { value: '7.5' } })
  expect(screen.getByText('The same total as the purchase order')).toBeDefined()
  fireEvent.click(await screen.findByRole('button', { name: 'Create it' }))
  await waitFor(() => expect(state.documents.some(({ type, taxRatePpm }) => type === 'invoice' && taxRatePpm === 75_000)).toBe(true))
  const made = state.documents.find(({ taxRatePpm }) => taxRatePpm === 75_000)
  await waitFor(() => expect(state.requests[1]?.quotationId).toBe(made?.id))
  expect(made).toMatchObject({ status: 'draft', whtRatePpm: 20_000 })
  expect(state.customers.find(({ id }) => id === made?.customerId)).toMatchObject({ name: 'Kano Feeds Ltd', address: '4 Mill Road, Kano' })
})

describe('a purchase order asked for', () => {
  it.each(['can you show me the recent po', 'show me the available purchase in order the latest one', 'Show me the latest PO', 'bring out the PO PDF', 'give me PO 4500100', 'show me the last order from Kano Feeds'])('is on the screen at once, and nobody is asked: %s', async (said) => {
    await say(said)
    const page = await screen.findByRole('button', { name: /^4500100.*1/ })
    expect(page).toHaveTextContent('PURCHASE ORDER 4500100')
    expect(screen.getAllByText('Purchase order 4500100')).toHaveLength(1)
    expect(await screen.findByText(/^4500100, Kano Feeds Ltd/)).toBeInTheDocument()
    expect(ask).not.toHaveBeenCalled()
    fireEvent.click(page)
    expect(await screen.findByRole('dialog')).toHaveTextContent('PURCHASE ORDER 4500100')
  })
  it('is up before the answer to the rest of it, which has all of it to go on', async () => {
    ask.mockImplementationOnce(() => new Promise(() => undefined))
    await say('what is on the latest PO?')
    await screen.findByText('Purchase order 4500100')
    await waitFor(() => expect(ask).toHaveBeenCalledOnce())
    expect(lastSent()).toMatch(/77A10-20301.*already, above your answer/)
  })
  it('says how many more there are, and the talk goes on from it', async () => {
    await say('show me the recent po')
    await screen.findByText(/There are 1 more/)
    ask.mockResolvedValueOnce(answer('One valve.'))
    await say('how many valves?')
    await screen.findByText('One valve.')
    expect(JSON.stringify(ask.mock.calls[0]?.[0])).toMatch(/show me the recent po.*4500100, Kano Feeds/)
  })
  it('is put up where the model finds it, and it can ask for one by name', async () => {
    ask.mockResolvedValueOnce(answer('', ['search_records', { kinds: ['purchase_order'] }])).mockResolvedValueOnce(answer('That one. [PO 4500100](12345678-0000-4f09-b9af-28eea91aad6f)'))
    await say('show me the latest purchase order that we have not billed')
    await screen.findByText('Purchase order 4500100')
    expect(screen.queryByText('Purchase order 4500099')).toBeNull()
    expect(document.body.textContent).toContain('That one. PO 4500100')
    expect(document.body.textContent).not.toMatch(/12345678|\]\(/)
    ask.mockResolvedValueOnce(answer('', ['make_pdf', { document_id: '3' }])).mockResolvedValueOnce(answer('There.'))
    await say('and the other thing')
    await screen.findByText('Request RFQ 7')
  })
})

describe('any document asked for', () => {
  const INVOICE = {
    id: 'd3', companyId: DEV_COMPANY_ID, type: 'invoice', status: 'issued', currency: 'NGN', issueDate: '2026-12-01', issuedReference: 'INV-0003', totalMinor: 500_000,
    lineItems: [{ id: 'l', description: 'Hose', quantityMilli: 1000, unitPriceMinor: 500_000, taxable: false }],
    frozenLabels: { printedTitle: 'INVOICE', partyLabel: 'To', signatureCaption: 'Signature', language: 'en' },
  }
  const shown = () => screen.findByRole('button', { name: 'Download PDF' })
  beforeEach(() => {
    state.documents.push(INVOICE as never)
  })
  it.each(['give me the invoice for the hose', 'let me see INV-0003', 'what is on the last invoice?', 'show me the paper with the 5,000 on it'])('is on the screen even where it was answered in words alone: %s', async (said) => {
    ask.mockResolvedValue(answer('It is INV-0003, for one hose.'))
    await say(said)
    await shown()
  })
  it('has its summary under it, and never instead of it', async () => {
    ask.mockResolvedValueOnce(answer('One hose, ₦5,000.'))
    await say('give me a summary of the invoice')
    const button = await shown()
    const words = await screen.findByText('One hose, ₦5,000.')
    expect(button.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(lastSent()).toMatch(/Hose.*already, above your answer/)
    expect(ask).toHaveBeenCalledOnce()
    expect(screen.getAllByRole('button', { name: 'Download PDF' })).toHaveLength(1)
  })
  it('and not for a question that is not about one', async () => {
    ask.mockResolvedValueOnce(answer('Okoro owes on INV-0003.'))
    await say('who owes me money?')
    await screen.findByText(/Okoro owes/)
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull()
  })
})

describe('prices looked up online', () => {
  it('are searched for, listed with their pages and in our money, and say nothing of the customer', async () => {
    ask.mockResolvedValueOnce(answer('', ['read_request', { request_id: '2' }])).mockResolvedValueOnce(search()).mockResolvedValueOnce(answer('The lowest is at cheap.example.'))
    await say('search the requested for the following online and restart the prices let me see')
    const list = await screen.findByRole('region', { name: `Prices online for ${PART}` })
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((row) => /₦[\d,.]+/.exec(row.textContent ?? '')?.[0])).toEqual(['₦145,000.00', '₦560,000.00'])
    expect(within(list).getByRole('link', { name: 'See the page: cheap.example' })).toHaveAttribute('href', 'https://cheap.example/valve')
    const [, how] = web.mock.calls[0] as [string, RequestInit]
    expect(String(how.body)).toContain(PART)
    expect(String(how.body)).not.toMatch(/kano/i)
    expect(JSON.stringify(how.headers)).not.toMatch(/authorization|key"/i)
    // The order is not put up again in answer to a search.
    expect(screen.queryByText('Purchase order 4500100')).toBeNull()

    ask.mockResolvedValueOnce(answer('What markup?'))
    fireEvent.click(within(list).getByRole('button', { name: 'Use this price: ₦145,000.00, cheap.example' }))
    await waitFor(() => expect(lastSent()).toContain(`Use ₦145,000.00 for ${PART}, the price from cheap.example.`))
  })
  it('go on nothing until the person has seen them and spoken', async () => {
    const quote = answer('', ['create_document', { type: 'quotation', new_customer: { name: 'Kano Feeds Ltd' }, lines: [{ part_number: PART, description: 'Valve', quantity: 1, unit_price: '145000' }] }])
    ask.mockResolvedValueOnce(search()).mockResolvedValueOnce(quote).mockResolvedValueOnce(answer('Here.'))
    await say(`search the price of ${PART} online, it is for Kano Feeds Ltd`)
    await screen.findByText('1 with no price')
    ask.mockResolvedValueOnce(quote).mockResolvedValueOnce(answer('Here.'))
    await say('use the cheapest and quote it')
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Create it' })).toHaveLength(2))
    expect(screen.getAllByText('1 with no price')).toHaveLength(1)
  })
  it('say so when the free search has had enough, and ask nobody else', async () => {
    status = 429
    ask.mockResolvedValueOnce(search('88C10-00001')).mockResolvedValueOnce(answer('Later.'))
    await say('check the price online')
    await screen.findByText(/free search has reached its limit/)
    expect(web).toHaveBeenCalledTimes(1)
  })
})
