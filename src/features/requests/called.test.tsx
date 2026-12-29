/**
 * A REQUEST IS CALLED BY THE BUYER'S OWN NUMBER, once somebody has said that is
 * it (owner, 29 Dec 2026). Through the whole app, in Requests; the chat's half
 * is in `assistant.test.tsx`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories } from '../../data/repositories'
import type { RequestRecord } from '../../domain/requests/types'
import { toCall } from './details'

const stored = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'r1', companyId: DEV_COMPANY_ID, number: 'REQ-0001', receivedAt: '2026-12-20', changedAt: '2026-12-20T09:00:00Z', buyerName: 'Okoro & Sons',
  buyerReference: '0007123', lineItems: [],
  pages: [{ id: 'p1', text: 'RFQ No: 0007123\n2 pcs hex bolt M12', addedAt: '2026-12-20T09:00:00Z' }],
  ...over,
})
function open(path: string, ...requests: RequestRecord[]) {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.requests.push(...requests)
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return () => repositories.requests.list(DEV_COMPANY_ID)
}
const question = async () => within(await screen.findByRole('region', { name: 'What this request is called' }))
const press = (within_: Awaited<ReturnType<typeof question>>, name: string) => fireEvent.click(within_.getByRole('button', { name }))
const heading = (name: string) => screen.findByRole('heading', { name })

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

describe('What a request is called', () => {
  it('is asked first, and is the number on it after a yes, everywhere', async () => {
    const saved = open('/requests/r1', stored())
    await heading('REQ-0001')
    const ask = await question()
    ask.getByText('Is this its number?')
    ask.getByText('RFQ 0007123')
    press(ask, 'Yes, that is it')
    await heading('RFQ 0007123')
    expect(screen.queryByRole('region', { name: 'What this request is called' })).toBeNull()
    // Its own number is still there to find it by, and is not given to another.
    expect((await saved())[0]).toMatchObject({ number: 'REQ-0001', buyerReference: 'RFQ 0007123' })
    screen.getByText('REQ-0001')
    // The same number, said in full: not a second request to ask about.
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is what they change it to', async () => {
    const saved = open('/requests/r1', stored())
    const ask = await question()
    press(ask, 'Change it')
    const box = ask.getByRole('textbox', { name: 'Is this its number?' })
    expect(box).toHaveValue('RFQ 0007123')
    fireEvent.change(box, { target: { value: 'PR 0099231' } })
    press(ask, 'Save this name')
    await heading('PR 0099231')
    expect((await saved())[0]?.buyerReference).toBe('PR 0099231')
  })

  it('is asked for where there is no number, once, and can be left', async () => {
    const { buyerReference: _none, ...rest } = stored({ pages: [{ id: 'p1', text: 'please quote cement', addedAt: '2026-12-20T09:00:00Z' }] })
    const saved = open('/requests/r1', rest, { ...rest, id: 'r2', number: 'REQ-0002' })
    const ask = await question()
    ask.getByText(/^I found no RFQ or PR number/)
    press(ask, 'Leave it as REQ-0001')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'What this request is called' })).toBeNull())
    await heading('REQ-0001')
    const [first, second] = [...(await saved())].sort((a, b) => a.number.localeCompare(b.number))
    expect(first === undefined ? null : toCall(first)).toBeNull()
    expect(second === undefined ? null : toCall(second)).toEqual({})
  })

  it('is on the list, which says which are still to be answered', async () => {
    open('/requests', stored({ pages: [{ id: 'p1', text: '', called: true, addedAt: '2026-12-20T09:00:00Z' }] }), stored({ id: 'r2', number: 'REQ-0002', buyerReference: '555001', pages: [{ id: 'p2', text: 'PR No. 555001', addedAt: '2026-12-20T09:00:00Z' }] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Gallery' }))
    await screen.findByText('Is it PR 555001?')
    screen.getByText('0007123')
    screen.getByText('REQ-0002')
    // Found by either.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'REQ-0001' } })
    await waitFor(() => expect(screen.queryByText('REQ-0002')).toBeNull())
    expect(screen.getAllByText('0007123').length).toBeGreaterThan(0)
  })

  it('is not a new question when it is only said in full', async () => {
    // The two were seen to have one number when they came, and kept apart.
    open('/requests/r1', stored(), stored({ id: 'r2', number: 'REQ-0002' }))
    press(await question(), 'Yes, that is it')
    await heading('RFQ 0007123')
    expect(screen.queryByText(/already has reference/)).toBeNull()
  })

  it('says so when another request has that very number', async () => {
    open('/requests/r1', stored({ buyerReference: '', pages: [{ id: 'p1', text: 'please quote cement', addedAt: '2026-12-20T09:00:00Z' }] }), stored({ id: 'r2', number: 'REQ-0002' }))
    const ask = await question()
    press(ask, 'Give it a name')
    fireEvent.change(ask.getByRole('textbox'), { target: { value: 'rfq no 0007123' } })
    press(ask, 'Save this name')
    await screen.findByText(/^REQ-0002 already has reference/)
  })

  it('is not asked while it is still being read, nor of one quoted without a number', () => {
    const { buyerReference: _none, ...rest } = stored()
    const [page] = rest.pages
    if (page === undefined) throw new Error('no page')
    expect(toCall({ ...rest, pages: [{ ...page, reading: 'waiting' }] })).toBeNull()
    expect(toCall({ ...rest, pages: [{ ...page, details: { state: 'waiting' } }] })).toBeNull()
    expect(toCall({ ...rest, quotationId: 'q' })).toBeNull()
    expect(toCall({ ...rest, pages: [{ ...page, details: { state: 'offered', found: { buyerReference: 'PR-0099231', lineItems: [] } } }] })).toEqual({ found: 'PR-0099231' })
  })
})
