/**
 * An order delivered in two trips, through the app (the owner, 26 Dec 2026).
 *
 * Goods owed work like money owed: what was ordered less what the waybills say
 * went out, worked out every time and kept nowhere.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { type DocumentRecord, createMemoryRepositories } from '../data/repositories'
import { money } from '../domain/money/money'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

const labels = (printedTitle: string) => ({ printedTitle, partyLabel: 'For', signatureCaption: 'Signed', language: 'en' })
const item = (id: string, description: string, count: number) => ({ id, description, quantityMilli: count * 1000, unitPriceMinor: 5_000_00, taxable: true })
const paper = (more: Partial<DocumentRecord> & Pick<DocumentRecord, 'id' | 'type'>): DocumentRecord => ({
  companyId: DEV_COMPANY_ID, status: 'issued', customerId: 'cus_1', currency: 'NGN', issueDate: '2026-12-20', issuedReference: more.id.toUpperCase(),
  lineItems: [item('l1', 'Alternator', 5)], frozenLabels: labels(more.type), totalMinor: 25_000_00, ...more,
})

export function business(documents: DocumentRecord[], over: (state: ReturnType<typeof devState>) => void = () => undefined) {
  const state = devState()
  const company = state.companies[0]
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'cus_1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Golden Sugar', address: '1 Broad St', labels: [] })
  state.documents.push(...documents)
  over(state)
  const repositories = createMemoryRepositories(state)
  const open = (path: string) => {
    cleanup()
    render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  }
  return { state, repositories, open }
}

const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }))
const waybills = (state: ReturnType<typeof devState>) => state.documents.filter((row) => row.type === 'waybill')

describe('delivering an order in two trips', () => {
  it('4 of 5 today and the fifth next week, each in one tap', async () => {
    const { state, open } = business([paper({ id: 'inv-1', type: 'invoice' })])
    open('/doc/inv-1')
    expect(await screen.findByText('0 of 5 items delivered · 5 still to go')).toBeInTheDocument()

    await press('Make waybill')
    // Already on the goods, holding all of it, with Save right there.
    const box = await screen.findByLabelText('Quantity: Alternator')
    expect(box).toHaveValue('5')

    // Six is one more than was ordered.
    await userEvent.clear(box)
    await userEvent.type(box, '6')
    expect(await screen.findByText('Only 5 left to deliver. 5 ordered, 0 already gone.')).toBeInTheDocument()
    await press(/^Save waybill/)
    expect(await screen.findByText('More is going out than was ordered.')).toBeInTheDocument()
    expect(waybills(state).map((row) => row.status)).toEqual(['draft'])

    await userEvent.clear(box)
    await userEvent.type(box, '4')
    await press(/^Save waybill/)
    await waitFor(() => expect(waybills(state).map((row) => row.status)).toEqual(['issued']))
    const [first] = waybills(state)
    expect(first).toMatchObject({ convertedFromId: 'inv-1', deliveryAddress: '1 Broad St', stillToFollow: [{ description: 'Alternator', quantityMilli: 1000 }] })
    expect(first?.lineItems.some((line) => 'unitPriceMinor' in line)).toBe(false)

    // Opened again, as after a reload: it was never written down, and it is still right.
    open('/doc/inv-1')
    expect(await screen.findByText('4 of 5 items delivered · 1 still to go')).toBeInTheDocument()
    expect(screen.getByText('Partly delivered')).toBeInTheDocument()
    await press('Make waybill')
    expect(await screen.findByLabelText('Quantity: Alternator')).toHaveValue('1')
    await press(/^Save waybill/)
    await waitFor(() => expect(waybills(state).map((row) => row.status)).toEqual(['issued', 'issued']))
    expect(waybills(state)[1]?.stillToFollow).toEqual([])

    open('/doc/inv-1')
    expect(await screen.findByText('5 of 5 items delivered · 0 still to go')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make waybill' })).toBeNull()
  })

  it('a line taken off waits underneath, and goes back on in one tap', async () => {
    const { open } = business([paper({ id: 'inv-1', type: 'invoice', lineItems: [item('l1', 'Alternator', 5), item('l2', 'Starter', 1)] })])
    open('/doc/inv-1')
    await press('Make waybill')
    await userEvent.click(await screen.findByRole('button', { name: 'Remove: Starter' }))
    expect(await screen.findByText('Not on this one')).toBeInTheDocument()
    await press('Add Starter')
    expect(await screen.findByLabelText('Quantity: Starter')).toHaveValue('1')
  })

  it('opens the waybill already started, and a cancelled one owes its goods again', async () => {
    const goods = { lineItems: [item('l1', 'Alternator', 4)], convertedFromId: 'inv-1', deliveryAddress: 'Gate', totalMinor: 0 }
    const { state, repositories, open } = business([paper({ id: 'inv-1', type: 'invoice' }), paper({ id: 'way-1', type: 'waybill', ...goods })])
    await repositories.documents.transition('way-1', 'void', { idempotencyKey: 'v' })
    open('/doc/inv-1')
    expect(await screen.findByText('0 of 5 items delivered · 5 still to go')).toBeInTheDocument()
    await press('Make waybill')
    await screen.findByLabelText('Quantity: Alternator')
    open('/doc/inv-1')
    await press('Finish the waybill')
    await screen.findByLabelText('Quantity: Alternator')
    expect(waybills(state)).toHaveLength(2)
    // On its own page it is carried on with, not made again.
    open(`/doc/${waybills(state)[1]?.id}`)
    await screen.findByText('0 of 5 items delivered · 5 still to go')
    expect(screen.queryByRole('button', { name: /(Make|Finish the) waybill/ })).toBeNull()
  })
})

describe('every paper of the job, from any of them', () => {
  const job = () =>
    business(
      [
        paper({ id: 'quo-1', type: 'quotation', status: 'accepted' }),
        paper({ id: 'inv-1', type: 'invoice', convertedFromId: 'quo-1' }),
        paper({ id: 'way-1', type: 'waybill', convertedFromId: 'inv-1', lineItems: [item('l1', 'Alternator', 4)] }),
        paper({ id: 'way-2', type: 'waybill', convertedFromId: 'inv-1', status: 'delivered', signedAt: '2026-12-22T10:00:00Z', lineItems: [item('l1', 'Alternator', 1)] }),
        paper({ id: 'rec-1', type: 'receipt', paymentId: 'pay-1', linkedInvoiceId: 'inv-1' }),
        paper({ id: 'way-9', type: 'waybill' }),
      ],
      (state) => {
        state.payments.push({
          id: 'pay-1', customerId: 'cus_1', amount: money('NGN', 10_000_00), paidAt: '2026-12-21T10:00:00Z', method: 'cash', source: 'manual',
          allocations: [{ id: 'a', paymentId: 'pay-1', invoiceId: 'inv-1', amount: money('NGN', 10_000_00) }],
        })
        state.requests.push({ id: 'req-1', companyId: DEV_COMPANY_ID, number: 'REQ-0001', receivedAt: '2026-12-19', changedAt: '2026-12-19T09:00:00Z', lineItems: [], pages: [], quotationId: 'quo-1' })
      },
    )
  const names: Record<string, RegExp> = {
    '/requests/req-1': /REQ-0001/, '/doc/quo-1': /QUO-1/, '/doc/inv-1': /INV-1/, '/doc/way-1': /WAY-1/, '/doc/way-2': /WAY-2/, '/doc/rec-1': /REC-1/,
  }

  it('each names all the others, one tap away', async () => {
    const { open } = job()
    for (const [path, own] of Object.entries(names)) {
      open(path)
      const card = await screen.findByRole('region', { name: 'Everything on this job' })
      for (const [other, name] of Object.entries(names)) {
        if (other === path) expect(within(card).queryByRole('button', { name }), `${path} to itself`).toBeNull()
        else expect(within(card).getByRole('button', { name }), `${path} to ${other}`).toBeInTheDocument()
      }
      expect(within(card).getByText(own)).toBeInTheDocument()
      expect(within(card).getByText(/Payment of/)).toBeInTheDocument()
    }
  })

  it('and the tap goes there', async () => {
    const { open } = job()
    open('/doc/way-1')
    await userEvent.click(within(await screen.findByRole('region', { name: 'Everything on this job' })).getByRole('button', { name: /QUO-1/ }))
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Everything on this job' })).queryByRole('button', { name: /QUO-1/ })).toBeNull())
  })

  it('a waybill names the customer’s other deliveries, and says which are signed for', async () => {
    const { open } = job()
    open('/doc/way-1')
    const others = await screen.findByRole('region', { name: 'Other deliveries to Golden Sugar' })
    expect(within(others).getAllByRole('button').map((one) => one.getAttribute('aria-label'))).toEqual([expect.stringMatching(/WAY-9/)])
    const card = screen.getByRole('region', { name: 'Everything on this job' })
    expect(within(card).getByText(/Not signed for yet/)).toBeInTheDocument()
    expect(within(card).getByText(/^Signed for/)).toBeInTheDocument()
  })
})

describe('goods owed, beside money owed', () => {
  const book = () =>
    business([
      paper({ id: 'inv-new', type: 'invoice', issueDate: '2026-12-22', lineItems: [item('l1', 'Starter', 2)] }),
      paper({ id: 'inv-old', type: 'invoice', issueDate: '2026-12-01', lineItems: [item('l1', 'Alternator', 5), item('l2', 'Fuel pipe', 1)] }),
      paper({ id: 'way-1', type: 'waybill', convertedFromId: 'inv-old', lineItems: [item('l1', 'Alternator', 4), item('l2', 'Fuel pipe', 1)] }),
      paper({ id: 'inv-done', type: 'invoice', lineItems: [item('l1', 'Hose', 1)] }),
      paper({ id: 'way-2', type: 'waybill', convertedFromId: 'inv-done', lineItems: [item('l1', 'Hose', 1)] }),
      paper({ id: 'inv-draft', type: 'invoice', status: 'draft', issuedReference: null, frozenLabels: null }),
    ])

  it('Home counts them, and the tap lists the same ones, oldest first, with what is left', async () => {
    const { open } = book()
    open('/')
    await press('Awaiting delivery: 2 orders with goods still to go')
    expect(await screen.findByRole('heading', { name: 'Awaiting delivery' })).toBeInTheDocument()
    const orders = screen.getAllByRole('button', { name: /^Invoice / })
    expect(orders.map((row) => row.getAttribute('aria-label'))).toEqual(['Invoice INV-OLD', 'Invoice INV-NEW'])
    expect(orders[0]).toHaveTextContent('Golden Sugar')
    expect(screen.getByText('1 × Alternator')).toBeInTheDocument()
    expect(screen.queryByText(/Fuel pipe/)).toBeNull()
  })

  it('one tap there makes the waybill for what is left', async () => {
    const { open } = book()
    open('/deliveries')
    await userEvent.click((await screen.findAllByRole('button', { name: 'Make waybill' }))[0] as HTMLElement)
    expect(await screen.findByLabelText('Quantity: Alternator')).toHaveValue('1')
    expect(screen.queryByLabelText('Quantity: Fuel pipe')).toBeNull()
  })

  it('keeps why it has not gone', async () => {
    const { open } = book()
    open('/deliveries')
    await press('Say why: Alternator')
    await userEvent.type(await screen.findByLabelText('Why Alternator has not gone'), 'Waiting on Kano{Enter}')
    expect(await screen.findByText('Waiting on Kano')).toBeInTheDocument()
    open('/deliveries')
    expect(await screen.findByText('Waiting on Kano')).toBeInTheDocument()
  })

  it('one for work leaves the list when somebody says so, and comes back when they were wrong', async () => {
    const { open } = book()
    open('/deliveries')
    await press('Nothing to deliver: Invoice INV-NEW')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Invoice INV-NEW' })).toBeNull())
    // Part of this one has gone, so it is not that kind.
    expect(screen.queryByRole('button', { name: 'Nothing to deliver: Invoice INV-OLD' })).toBeNull()
    open('/')
    await screen.findByRole('button', { name: 'Awaiting delivery: 1 order with goods still to go' })
    open('/doc/inv-new')
    await press('There is something')
    expect(await screen.findByText('0 of 2 items delivered · 2 still to go')).toBeInTheDocument()
    await press('Nothing to deliver')
    await screen.findByRole('button', { name: 'There is something' })
  })

  it('says so when there is nothing left to deliver', async () => {
    const { open } = business([])
    open('/deliveries')
    expect(await screen.findByText('Nothing waiting')).toBeInTheDocument()
  })

  it('is on the customer’s page, beside what they owe', async () => {
    const { open } = book()
    open('/customers/cus_1')
    const goods = await screen.findByRole('region', { name: 'Goods still to go' })
    expect(within(goods).getByText('1 × Alternator')).toBeInTheDocument()
    expect(within(goods).getByText('2 × Starter')).toBeInTheDocument()
  })

  it.each([
    ['what’s still owed to Golden Sugar?', ['INV-OLD', 'INV-NEW']],
    ['not delivered', ['INV-OLD', 'INV-NEW']],
    ['what haven’t I delivered', ['INV-OLD', 'INV-NEW']],
    ['partly delivered', ['INV-OLD']],
    ['awaiting delivery starter', ['INV-NEW']],
    ['delivered golden', ['INV-DONE']],
    ['still owed to Dangote', []],
    ['what is owed to me', []],
  ])('is found by “%s”', async (query, expected) => {
    const { open } = book()
    open('/')
    await userEvent.type(await screen.findByRole('searchbox'), query)
    await waitFor(() => {
      const found = screen.queryAllByRole('button', { name: /INV-/ }).map((row) => /INV-(NEW|OLD|DONE|DRAFT)/.exec(row.textContent ?? '')?.[0])
      expect(found.sort()).toEqual([...expected].sort())
      // The results have arrived, one way or the other.
      expect(screen.getByText(expected.length === 0 ? `Nothing matched "${query}"` : `${expected.length} found`)).toBeInTheDocument()
    })
  })
})
