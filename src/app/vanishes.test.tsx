/** Nothing vanishes silently, through the app (owner, 1 Jan 2027). */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { type DocumentRecord, type PeopleRepository, type Role, createMemoryRepositories } from '../data/repositories'
import { money } from '../domain/money/money'
import { App } from './App'
import { allActions, pressAction } from './pressAction'
import { DEV_COMPANY_ID, devState } from './seed'

const TODAY = new Date().toISOString()
const paper = (id: string, type: DocumentRecord['type'], more: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id, companyId: DEV_COMPANY_ID, type, status: 'issued', customerId: 'cus_1', currency: 'NGN', issueDate: TODAY.slice(0, 10), issuedReference: id.toUpperCase(),
  lineItems: [{ id: 'l1', description: 'Alternator', quantityMilli: 5_000, unitPriceMinor: 5_000_00, taxable: false }],
  frozenLabels: { printedTitle: type.toUpperCase(), partyLabel: 'For', signatureCaption: 'Signed', language: 'en' }, totalMinor: 25_000_00, ...more,
})
const draft = () => paper('d1', 'quotation', { status: 'draft', issuedReference: null, frozenLabels: null, referenceOverride: 'QUO-77' })

function business(papers: DocumentRecord[], role: Role = 'owner', hasPaid = false) {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'cus_1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Golden Sugar', labels: [] })
  state.documents.push(...papers)
  if (hasPaid) {
    state.payments.push({
      id: 'p1', customerId: 'cus_1', amount: money('NGN', 25_000_00), paidAt: TODAY, method: 'cash', source: 'manual',
      allocations: [{ id: 'a1', paymentId: 'p1', invoiceId: 'inv-1', amount: money('NGN', 25_000_00) }],
    })
  }
  const people: PeopleRepository = {
    list: () => Promise.resolve([{ id: 'u1', name: 'Musa', role, isMe: true }, { id: 'u2', name: 'Ada', role: 'owner', isMe: false }]),
    asked: () => Promise.resolve([]),
    setRole: () => Promise.resolve(),
    ask: () => Promise.resolve(),
  }
  const repositories = { ...createMemoryRepositories(state), people }
  const open = (path: string) => {
    cleanup()
    render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  }
  return { state, repositories, open }
}
const press = async (name: string | RegExp) => void fireEvent.click(await screen.findByRole('button', { name }))
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }))

describe('a draft', () => {
  it('goes to the Bin after one question, and Undo puts the same one back', async () => {
    const { state, repositories, open } = business([draft()])
    open('/doc/d1')
    await pressAction('Delete draft')
    expect(state.documents).toHaveLength(1)
    fireEvent.click((await sheet('Delete this draft?')).getByRole('button', { name: 'Delete draft' }))
    await waitFor(() => expect(state.documents).toHaveLength(0))
    expect(await repositories.bin.list(DEV_COMPANY_ID)).toHaveLength(1)
    await press('Undo')
    await waitFor(() => expect(state.documents).toEqual([draft()]))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull())
  })

  it('is put back from the Bin in Settings with its number, and both are in the activity', async () => {
    const { state, repositories, open } = business([draft()])
    await repositories.documents.discardDraft('d1', { idempotencyKey: 'x' })
    open('/settings/bin')
    await screen.findByText('Draft quotation QUO-77')
    expect(screen.getByText(/30 days left/)).toBeInTheDocument()
    await press('Put back: Draft quotation QUO-77')
    await screen.findByText('Nothing in the Bin')
    expect(state.documents).toEqual([draft()])
    open('/settings/activity')
    await screen.findByText('Draft quotation QUO-77 put back')
    expect(screen.getByText('Draft quotation QUO-77 deleted')).toBeInTheDocument()
    // Nothing beside a line: there is no way to change one.
    expect(within(screen.getAllByRole('list').find((list) => list.textContent?.includes('QUO-77')) as HTMLElement).queryAllByRole('button')).toEqual([])
    fireEvent.change(screen.getByLabelText('Search the activity'), { target: { value: 'put back' } })
    expect(screen.queryByText('Draft quotation QUO-77 deleted')).toBeNull()
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-01-01' } })
    expect(screen.getByText('Nothing matches that.')).toBeInTheDocument()
  })

  it('is asked about before the Bin is emptied', async () => {
    const { repositories, open } = business([draft()])
    await repositories.documents.discardDraft('d1', { idempotencyKey: 'x' })
    open('/settings/bin')
    await press('Empty the Bin')
    expect(await repositories.bin.list(DEV_COMPANY_ID)).toHaveLength(1)
    fireEvent.click((await sheet('Empty the Bin?')).getByRole('button', { name: 'Empty the Bin' }))
    await screen.findByText('Nothing in the Bin')
    expect(await repositories.bin.list(DEV_COMPANY_ID)).toHaveLength(0)
  })
})

describe('what was issued', () => {
  it.each([['invoice', 'Cancel invoice'], ['quotation', 'Cancel quotation'], ['waybill', 'Cancel waybill']] as const)('offers a %s no Delete, only %s', async (type, words) => {
    const { open } = business([paper('x-1', type)])
    open('/doc/x-1')
    const offered = await allActions()
    expect(offered).toContain(words)
    expect(offered.filter((name) => /delete/i.test(name))).toEqual([])
  })

  it('a cancelled waybill needs its number and why, and its goods are to deliver again, on Home too', async () => {
    const { state, repositories, open } = business([paper('inv-1', 'invoice'), paper('way-1', 'waybill', { convertedFromId: 'inv-1' })])
    open('/')
    await screen.findByRole('button', { name: /Golden Sugar|INV-1/ }).catch(() => undefined)
    expect(screen.queryByRole('button', { name: /^To deliver/ })).toBeNull()
    open('/doc/way-1')
    await pressAction('Cancel waybill')
    const asked = await sheet('Cancel waybill')
    const go = asked.getByRole('button', { name: 'Cancel waybill' })
    expect(go).toBeDisabled()
    fireEvent.change(asked.getByLabelText('Type WAY-1 to go on'), { target: { value: 'way-1' } })
    expect(go).toBeDisabled()
    fireEvent.change(asked.getByLabelText('Why is it cancelled?'), { target: { value: 'Truck broke down' } })
    fireEvent.change(asked.getByLabelText('Type WAY-1 to go on'), { target: { value: 'WAY-2' } })
    expect(go).toBeDisabled()
    fireEvent.change(asked.getByLabelText('Type WAY-1 to go on'), { target: { value: ' way-1 ' } })
    fireEvent.click(go)
    expect(await screen.findByText('Cancelled: Truck broke down')).toBeInTheDocument()
    expect(state.documents.find(({ id }) => id === 'way-1')).toMatchObject({ status: 'void', issuedReference: 'WAY-1', cancelReason: 'Truck broke down' })
    open('/doc/inv-1')
    await screen.findByText('0 of 5 items delivered · 5 still to go')
    open('/')
    await screen.findByRole('button', { name: /^To deliver 1/ })
    expect((await repositories.bin.activity(DEV_COMPANY_ID)).map(({ action, name, reason }) => [action, name, reason])).toEqual([['cancelled', 'WAY-1', 'Truck broke down']])
  })

  it('a cancelled payment is owed again, and both halves of it are kept', async () => {
    const { state, open } = business([paper('inv-1', 'invoice')], 'owner', true)
    open('/doc/inv-1')
    await screen.findByText('Settled in full')
    await press('Cancel payment')
    const asked = within(await screen.findByRole('dialog', { name: /25,000\.00/ }))
    fireEvent.change(asked.getByLabelText('Type INV-1 to go on'), { target: { value: 'INV-1' } })
    fireEvent.change(asked.getByLabelText('Why is it cancelled?'), { target: { value: 'Bounced' } })
    fireEvent.click(asked.getByRole('button', { name: 'Cancel payment' }))
    await waitFor(() => expect(state.payments).toHaveLength(2))
    await waitFor(() => expect(screen.queryByText('Settled in full')).toBeNull())
    expect(state.payments[0]?.amount.minor).toBe(25_000_00)
    open('/customers/cus_1')
    expect((await screen.findAllByText(/₦25,000\.00/)).length).toBeGreaterThan(0)
  })
})

describe('staff', () => {
  it('may delete a draft, and are shown no way to cancel, put back or empty', async () => {
    const { repositories, open } = business([draft(), paper('inv-1', 'invoice')], 'staff', true)
    open('/doc/inv-1')
    await screen.findByText('Settled in full')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel payment' })).toBeNull())
    expect((await allActions()).filter((name) => /^(cancel|delete|void)/i.test(name))).toEqual([])
    open('/doc/d1')
    expect(await allActions()).toContain('Delete draft')
    await repositories.documents.discardDraft('d1', { idempotencyKey: 'x' })
    open('/settings/bin')
    await screen.findByText('Draft quotation QUO-77')
    await screen.findByText('The owner can put these back.')
    expect(screen.queryByRole('button', { name: /Put back|Empty the Bin/ })).toBeNull()
    open('/settings/people')
    await screen.findByText('Only the owner can change this.')
    expect(screen.queryByRole('button', { name: /^Make/ })).toBeNull()
  })
})
