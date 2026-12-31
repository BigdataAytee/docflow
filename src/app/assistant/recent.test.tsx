/** 30 Dec 2026: a request's items in a table, the latest that came in, and the chats gone back to. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { Assistant, AssistantAnswer } from '../../data/assistant'
import type { ChatLine } from '../../data/chats'
import { createMemoryRepositories } from '../../data/repositories'
import { App } from '../App'
import { DEV_COMPANY_ID, devState } from '../seed'
import { forgetChat } from './chat'
import { connectAssistant } from './connect'

/** What the browser's own store does, which this one has not got: a copy goes in, and a copy comes out. */
const store = vi.hoisted(() => ({ lines: new Map<string, unknown>(), whole: new Map<string, string>() }))
vi.mock('../../data/chats', () => ({
  chatLines: async (companyId: string) => ([...store.lines.values()] as ChatLine[]).filter((line) => line.companyId === companyId).sort((a, b) => b.at.localeCompare(a.at)),
  wholeChat: async (id: string) => (store.whole.has(id) ? structuredClone(JSON.parse(store.whole.get(id) ?? '')) : undefined),
  putChat: async (line: ChatLine, chat: unknown) => {
    store.lines.set(line.id, line)
    store.whole.set(line.id, JSON.stringify(structuredClone(chat)))
  },
  forgetChats: async () => undefined,
}))

const ask = vi.fn<Assistant['ask']>()
const READY = { on: true, owner: true, spent: 0, limit: 10_000 }
const answer = (text: string, ...calls: (readonly [string, object])[]): AssistantAnswer => ({
  content: [...(text === '' ? [] : [{ type: 'text', text }]), ...calls.map(([name, input], at) => ({ type: 'tool_use', id: `t${at}`, name, input }))],
  more: calls.length > 0, spent: 1, limit: 10_000,
})
const request = (id: string, of: string, addedAt: string, description: string, more: object = {}) => ({
  id, companyId: DEV_COMPANY_ID, number: `REQ-000${id}`, buyerName: 'Kano Feeds Ltd', buyerReference: of, receivedAt: '2026-12-30', changedAt: addedAt,
  lineItems: [{ description, itemNumber: `A${id}00`, quantityMilli: 20_000, unit: 'each' }, { description: 'Gasket', quantityMilli: 0 }],
  pages: [{ id: `p${id}`, text: `RFQ ${of}`, called: true, addedAt, ...more }],
})
let state: ReturnType<typeof devState>
const start = (): void => void render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath="/assistant" />)
beforeEach(() => {
  cleanup()
  localStorage.clear()
  forgetChat()
  store.lines.clear()
  store.whole.clear()
  ask.mockReset()
  connectAssistant(null)
  connectAssistant({ ask, standing: async () => READY, turn: async () => READY, tell: async () => READY, learn: async () => READY, contact: () => Promise.reject(new Error('no')), log: async () => undefined, latest: async () => [] })
  state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures', phone: '0809 111 2222' }
  state.requests = [request('1', 'RFQ 71', '2026-12-30T14:00:00Z', 'Oil filter')] as never
  start()
})
afterEach(() => {
  forgetChat()
  connectAssistant(null)
})
async function say(text: string): Promise<void> {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Ask anything' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
const sent = (at = -1): string => JSON.stringify(ask.mock.calls.at(at)?.[0].at(-1))
const cells = (table: HTMLElement): string[][] => within(table).getAllByRole('row').map((row) => [...row.children].map((cell) => cell.textContent ?? ''))
const put = async (count = 1): Promise<void> => waitFor(() => expect(store.lines.size).toBe(count), { timeout: 3_000 })
const list = async (): Promise<HTMLElement> => {
  fireEvent.click(await screen.findByRole('button', { name: 'Recent chats' }))
  return screen.findByRole('dialog', { name: 'Recent chats' })
}

it('puts what is on a request in a table, with nobody asked', async () => {
  await say('show me the request')
  await screen.findByText('Request RFQ 71')
  await say('Make a table for me on it')
  const table = await screen.findByRole('table')
  expect(cells(table)).toEqual([['No.', 'Part number', 'Description', 'Qty', 'Unit'], ['1', 'A100', 'Oil filter', '20', 'each'], ['2', '', 'Gasket', '', '']])
  expect(ask).not.toHaveBeenCalled()
})

it('gives the one that came in last, and tells the assistant which that is', async () => {
  ask.mockResolvedValue(answer('It is for a filter.'))
  await say('show me the latest request')
  await screen.findByText('Request RFQ 71')
  await say('what is it for?')
  await screen.findByText('It is for a filter.')
  expect(sent()).not.toContain('Put in Requests')
  // Put in from somewhere else, while this one is being talked of.
  state.requests.push(request('2', 'RFQ 72', '2026-12-30T15:00:00Z', 'Fuel filter') as never)
  fireEvent.focus(window)
  await waitFor(async () => {
    await say('anything newer?')
    expect(sent()).toMatch(/Put in Requests since they last spoke: RFQ 72, request_id 2\./)
  })
  await say('show me the latest one')
  await screen.findByText('Request RFQ 72')
})

it('draws a table the assistant writes', async () => {
  ask.mockResolvedValue(answer('Two unpaid:\n| Invoice | Owed |\n| --- | ---: |\n| **INV-0001** | ₦5,000.00 |\n| INV-0002 |\n\nShall I remind them?'))
  await say('put the unpaid invoices in a table')
  expect(cells(await screen.findByRole('table'))).toEqual([['Invoice', 'Owed'], ['INV-0001', '₦5,000.00'], ['INV-0002', '']])
  await screen.findByText('Shall I remind them?')
})

it('keeps each chat, and goes on from where it was left, after the app was closed too', async () => {
  await say('show me the request')
  await screen.findByText('Request RFQ 71')
  await put()
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
  ask.mockResolvedValueOnce(answer('Nobody.'))
  await say('who owes me money?')
  await screen.findByText('Nobody.')
  await put(2)
  // The tab is closed, and opened again another time.
  forgetChat()
  cleanup()
  start()
  const panel = await list()
  const rows = await within(panel).findAllByRole('button', { name: /RFQ 71|owes/ })
  expect(rows.map((row) => row.textContent)).toEqual(['who owes me money?', 'RFQ 71 · REQ-0001 · Kano Feeds Ltdshow me the request'])
  fireEvent.click(rows[1] as HTMLElement)
  await screen.findByText('Request RFQ 71')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('Nobody.')).toBeNull()
  // "It" is what it was then, with what was said and no more than would have been sent.
  ask.mockResolvedValueOnce(answer('Twenty.'))
  await say('how many filters is it?')
  await screen.findByText('Twenty.')
  expect(JSON.stringify(ask.mock.calls.at(-1)?.[0])).toMatch(/show me the request.*request RFQ 71 from Kano Feeds Ltd.*how many filters/)
  await waitFor(async () => expect([...(store.lines.values() as Iterable<ChatLine>)].sort((a, b) => b.at.localeCompare(a.at))[0]?.about).toContain('RFQ 71'), { timeout: 3_000 })
  expect(store.lines.size).toBe(2)
})

it('asks about a document nobody saved before going to another chat, and it can still be made there', async () => {
  await say('show me the request')
  await put()
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
  ask.mockResolvedValueOnce(answer('', ['create_document', { type: 'invoice', new_customer: { name: 'Okoro and Sons' }, lines: [{ description: 'Cement', quantity: 5, unit_price: '9000' }] }])).mockResolvedValueOnce(answer('Five bags.'))
  await say('make an invoice for Okoro and Sons, 5 bags of cement at 9,000')
  await screen.findByRole('button', { name: 'Create it' })
  await screen.findByText('Five bags.')
  await put(2)
  fireEvent.click(await within(await list()).findByRole('button', { name: /RFQ 71/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Don’t save' }))
  await screen.findByText('Request RFQ 71')
  fireEvent.click(await within(await list()).findByRole('button', { name: /Okoro/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Create it' }))
  await screen.findByText(/is saved as a draft/)
})

it('brings back what was not saved in the chat it was made in, and only there', async () => {
  ask.mockResolvedValueOnce(answer('', ['create_document', { type: 'invoice', new_customer: { name: 'Okoro and Sons' }, lines: [{ description: 'Cement', quantity: 5, unit_price: '9000' }] }])).mockResolvedValueOnce(answer('Five bags.'))
  await say('make an invoice for Okoro and Sons, 5 bags of cement at 9,000')
  await screen.findByText('Five bags.')
  await put()
  forgetChat()
  cleanup()
  start()
  fireEvent.click(await within(await screen.findByRole('dialog', { name: /You left the chat/ })).findByRole('button', { name: 'Back to the chat' }))
  await screen.findByText('Five bags.')
  expect(screen.getAllByRole('button', { name: 'Create it' })).toHaveLength(1)
})

it('can be asked again where it was left before it was answered', async () => {
  ask.mockImplementationOnce(() => new Promise(() => undefined))
  await say('who owes me money?')
  await put()
  forgetChat()
  cleanup()
  start()
  fireEvent.click(await within(await list()).findByRole('button', { name: /owes/ }))
  await screen.findByText('This was left before it was answered.')
  ask.mockResolvedValueOnce(answer('Nobody.'))
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText('Nobody.')
})

it('says so when one is not there any more', async () => {
  await say('show me the request')
  await put()
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
  store.whole.clear()
  fireEvent.click(await within(await list()).findByRole('button', { name: /RFQ 71/ }))
  await screen.findByText(/could not be opened/)
})
