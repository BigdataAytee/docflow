/** PURCHASE ORDERS ON THE SCREENS: their own tab, matched by themselves, and both sides say so (owner, 29 Dec 2026). */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../app/App'
import { DEV_COMPANY_ID, devState } from '../../app/seed'
import { createMemoryRepositories, type MemoryState } from '../../data/repositories/memory/store'
import type { RequestRecord } from '../../domain/requests/types'
import { isOrder } from '../../domain/requests/order'
import { queueFiles } from '../../web/share-target'

const words = vi.hoisted(() => ({ text: '' }))
vi.mock('../../features/photos/resize', async (real) => ({
  ...(await real<typeof import('../photos/resize')>()),
  pageCopy: async () => ({ smaller: false, thumb: 'data:image/jpeg;base64,dGh1bWI=', dataUrl: 'data:image/jpeg;base64,cGFnZQ==' }),
}))
vi.mock('./files/land', async (real) => ({ ...(await real<typeof import('./files/land')>()), readPicture: async () => ({ text: words.text, words: [] }) }))

const request = (id: string, more: Partial<RequestRecord> = {}): RequestRecord => ({
  id, companyId: DEV_COMPANY_ID, number: `REQ-000${id}`, receivedAt: '2026-12-01', changedAt: '2026-12-01T09:00:00Z', buyerName: 'Okoro & Sons', lineItems: [],
  pages: [{ id: `pg_${id}`, text: 'Hose', called: true, addedAt: '2026-12-01T09:00:00Z' }], ...more,
})
const order = (id: string, text: string): RequestRecord => request(id, { buyerName: '', pages: [{ id: `pg_${id}`, text, order: {}, addedAt: '2026-12-02T09:00:00Z' }] })

function open(path: string, requests: RequestRecord[]) {
  const state: MemoryState = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.requests.push(...requests)
  render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return state
}
const picture = (name = 'po.png') => new File([`${name}${Math.random()}`], name, { type: 'image/png' })
const HOSE = request('1', { buyerReference: 'RFQ 0080743' })
const SHEETS = request('2', { buyerReference: 'PR 99120' })

beforeEach(() => void (words.text = ''))

describe('the two tabs', () => {
  it('keep the orders and the requests apart, and each says which it answers', async () => {
    const user = userEvent.setup()
    open('/requests', [HOSE, SHEETS, order('3', 'PURCHASE ORDER\nPO No: 4500012345\nYour ref: RFQ 0080743')])
    const rows = await screen.findAllByRole('button', { name: /^Pages of/ })
    expect(rows.map((row) => row.getAttribute('aria-label')?.split(' · ')[0])).toEqual(['Pages of PR 99120', 'Pages of RFQ 0080743'])
    expect(screen.getAllByText('PO received')).toHaveLength(1)
    await user.click(screen.getByRole('tab', { name: 'PO' }))
    expect(await screen.findByText('PO 4500012345')).toBeInTheDocument()
    expect(screen.getByText('For RFQ 0080743')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pages of RFQ/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Create quotation/ })).toBeNull()
  })

  it('go from one to the other', async () => {
    const user = userEvent.setup()
    open('/requests/3', [HOSE, order('3', 'PO No: 4500012345\nYour ref: RFQ 0080743')])
    await user.click(await screen.findByRole('button', { name: /^For RFQ 0080743/ }))
    await user.click(await screen.findByRole('button', { name: /^PO received: PO 4500012345/ }))
    expect(await screen.findByRole('heading', { name: 'PO 4500012345' })).toBeInTheDocument()
  })
})

describe('an order dropped in', () => {
  it.each([['/requests?tab=po', 'PO No: 4500012345\nYour ref: RFQ 0080743'], ['/requests', 'PURCHASE ORDER\nPO No: 4500012345\nYour ref: RFQ 0080743']])('at %s is an order, matched by itself', async (path, text) => {
    words.text = text
    const state = open(path, [HOSE, SHEETS])
    await screen.findAllByRole('tab')
    queueFiles([picture()])
    expect(await screen.findByRole('button', { name: /^For RFQ 0080743/ })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'PO 4500012345' })).toBeInTheDocument()
    expect(state.requests.filter(isOrder)).toHaveLength(1)
  })

  it('stays a request when it is one, and is not moved again once somebody has said', async () => {
    const user = userEvent.setup()
    words.text = 'PURCHASE ORDER\nPO No: 4500012345'
    const state = open('/requests', [])
    await screen.findAllByRole('tab')
    queueFiles([picture()])
    await screen.findByRole('heading', { name: 'PO 4500012345' })
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(screen.getByRole('button', { name: 'Move to Requests' }))
    await screen.findByRole('heading', { name: 'REQ-0001' })
    expect(state.requests.some(isOrder)).toBe(false)
  })

  it('not even when another page of it is read', async () => {
    const user = userEvent.setup()
    words.text = 'PURCHASE ORDER'
    const state = open('/requests', [])
    await screen.findAllByRole('tab')
    queueFiles([picture()])
    await screen.findByRole('heading', { name: 'PO-0001' })
    await user.click(screen.getByRole('button', { name: 'Actions' }))
    await user.click(screen.getByRole('button', { name: 'Move to Requests' }))
    await screen.findByRole('heading', { name: 'REQ-0001' })
    await user.click(screen.getByRole('button', { name: 'Add another page' }))
    await user.upload(screen.getByRole('dialog').querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement, picture('two.png'))
    await waitFor(() => expect(state.requests[0]?.pages.map((page) => page.text)).toEqual(['PURCHASE ORDER', 'PURCHASE ORDER']))
    await new Promise((done) => setTimeout(done, 100))
    expect(state.requests.some(isOrder)).toBe(false)
  })
})

describe('where nobody can tell which it is for', () => {
  it('one is picked by hand, and changed', async () => {
    const user = userEvent.setup()
    const state = open('/requests/3', [HOSE, SHEETS, order('3', 'PO No: 4500012345')])
    expect(await screen.findByText('No request found for this')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Choose the request' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /PR 99120/ }))
    expect(await screen.findByRole('button', { name: /^For PR 99120/ })).toBeInTheDocument()
    expect(state.requests.find(({ id }) => id === '3')?.pages[0]?.order).toEqual({ of: '2' })
    await user.click(screen.getByRole('button', { name: /Not this one/ }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'None of them' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^For PR/ })).toBeNull())
  })

  it('the likely ones are there to tap', async () => {
    const user = userEvent.setup()
    const line = [{ description: 'Hose', itemNumber: '32A66-10101', quantityMilli: 1000 }]
    open('/requests/3', [{ ...HOSE, lineItems: line }, { ...SHEETS, lineItems: line }, order('3', 'PO No: 4500012345\n32A66-10101 hose')])
    expect(await screen.findByText('Which request is this for?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^RFQ 0080743/ }))
    expect(await screen.findByRole('button', { name: /^For RFQ 0080743/ })).toBeInTheDocument()
  })
})
