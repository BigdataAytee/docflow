/** Faults found by walking whole sales on the finished site (28 Dec 2026). */
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { createMemoryRepositories } from '../data/repositories'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

const document = (id: string, over: object) => ({
  id, companyId: DEV_COMPANY_ID, type: 'invoice', status: 'issued', customerId: 'c', currency: 'NGN', issuedReference: id.toUpperCase(), frozenLabels: null, totalMinor: 10_000_000, issueDate: '2026-12-01',
  lineItems: [{ id: 'l', description: 'Roofing sheets', quantityMilli: 1000, taxable: true, unitPriceMinor: 10_000_000 }],
  ...over,
})
function open(path: string, documents: object[]) {
  const state = devState()
  state.customers = [{ id: 'c', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Okoro & Sons', labels: [] }] as never
  state.documents = documents as never
  const repositories = createMemoryRepositories(state)
  return { repositories, show: () => render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />) }
}

describe('Guard: only one bill asks for the money', () => {
  it('offers no payment on one whose rest is billed on another, nor on one replaced', async () => {
    open('/list/invoice', [
      document('inv-1', {}),
      document('inv-2', { billsBalanceOfId: 'inv-1', totalMinor: 7_000_000 }),
      document('inv-3', { billsBalanceOfId: 'inv-1', supersedesId: 'inv-2', totalMinor: 5_000_000 }),
    ]).show()
    await screen.findByText('Balance billed')
    expect(screen.getByText('Replaced')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Record payment/ })).toHaveLength(1)
  })
})

describe('Guard: “They’ve paid” knows which offer it was pressed on', () => {
  const offer = document('quo-1', { type: 'quotation', status: 'accepted' })

  it('never asks which, not even while it is working', async () => {
    const { repositories, show } = open('/doc/quo-1', [offer])
    repositories.documents.createDraft = () => new Promise(() => undefined)
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'They’ve paid' }))
    await new Promise((done) => setTimeout(done, 300))
    expect(screen.queryByText('New sale / cash payment')).toBeNull()
  })
  it('says so when it could not be done', async () => {
    const { repositories, show } = open('/doc/quo-1', [offer])
    repositories.documents.createDraft = vi.fn(() => Promise.reject(new Error('the line dropped')))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'They’ve paid' }))
    expect(await screen.findByText(/the line dropped/)).toBeInTheDocument()
  })
})

describe('Guard: saved items offered while a name is typed', () => {
  it('are out of the way once somebody has gone on to how many', async () => {
    const { repositories, show } = open('/new/invoice', [])
    repositories.items.suggest = () => Promise.resolve([{ id: 'i', companyId: DEV_COMPANY_ID, name: 'Roofing sheets, long span', usageCount: 1 }] as never)
    show()
    fireEvent.click((await screen.findAllByRole('button', { name: 'Items' }))[0] as HTMLElement)
    fireEvent.change(await screen.findByLabelText('Description'), { target: { value: 'Roofing' } })
    await screen.findByText('Roofing sheets, long span')
    fireEvent.focus(screen.getByLabelText('Qty'))
    expect(screen.queryByText('Roofing sheets, long span')).toBeNull()
  })
})
