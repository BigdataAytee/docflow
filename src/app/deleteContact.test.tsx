/** A contact is deleted from its own page (owner, 31 Dec 2026), and what was made for it stays as it was. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { createMemoryRepositories } from '../data/repositories'
import { FORMER } from '../domain/customers/former'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

afterEach(cleanup)

function open(path: string) {
  const state = devState()
  state.companies[0] = { ...state.companies[0]!, name: 'Any Business' }
  const who = (id: string, name: string) => ({ id, companyId: DEV_COMPANY_ID, kind: 'company' as const, name, labels: [] })
  state.customers = [who('free', 'Ade Stores'), who('billed', 'Bola Mills')]
  state.documents = [
    { id: 'd', companyId: DEV_COMPANY_ID, type: 'quotation', status: 'issued', customerId: 'billed', currency: 'NGN', issuedReference: 'QUO-0001', frozenLabels: null, totalMinor: 100, issueDate: '2026-12-01', lineItems: [{ id: 'a', description: 'Hose', quantityMilli: 1000, taxable: true, unitPriceMinor: 100 }] },
  ] as never
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  return () => repositories.customers.list(DEV_COMPANY_ID)
}
async function remove(what: 'Delete' | 'Archive' = 'Delete'): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: `${what} this customer` }))
  const asked = await screen.findByRole('dialog')
  fireEvent.click(within(asked).getByRole('button', { name: `${what} this customer` }))
}

describe('deleting a contact', () => {
  it('takes away one with nothing to their name, and goes back to the list', async () => {
    const kept = open('/customers/free')
    await remove()
    await waitFor(() => expect(screen.queryByText('Ade Stores')).toBeNull())
    expect(await screen.findByText('Bola Mills')).toBeInTheDocument()
    expect((await kept()).map(({ id }) => id)).toEqual(['billed'])
  })
  it('never deletes one with documents: they are archived, with the documents theirs, and brought back', async () => {
    const kept = open('/customers/billed')
    expect(await screen.findByRole('button', { name: 'Archive this customer' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
    await remove('Archive')
    await screen.findByText('Ade Stores')
    await waitFor(async () => expect((await kept()).find(({ id }) => id === 'billed')).toMatchObject({ name: 'Bola Mills', labels: [FORMER] }))
    fireEvent.click(await screen.findByText('Archived (1)'))
    fireEvent.click(screen.getByRole('button', { name: 'Bring back: Bola Mills' }))
    await waitFor(async () => expect((await kept()).find(({ id }) => id === 'billed')?.labels).toEqual([]))
    expect(screen.queryByText(/^Archived/)).toBeNull()
  })
  it('puts one back with Undo, the same one', async () => {
    const kept = open('/customers/free')
    await remove()
    fireEvent.click(within(await screen.findByText('Customer Ade Stores deleted').then((words) => words.parentElement!)).getByRole('button', { name: 'Undo' }))
    await waitFor(async () => expect((await kept()).map(({ id }) => id)).toContain('free'))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
  it('is not done until they say so', async () => {
    const kept = open('/customers/free')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this customer' }))
    await screen.findByRole('dialog')
    expect(await kept()).toHaveLength(2)
  })
  it('goes to the next line on Enter in the address, and keeps the lines', async () => {
    const user = userEvent.setup()
    const kept = open('/customers/free')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.type(await screen.findByRole('textbox', { name: 'Address' }), 'Ade Mills Plc{Enter}Ijora, Lagos')
    expect((await kept()).find(({ id }) => id === 'free')?.address).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await kept()).find(({ id }) => id === 'free')?.address).toBe('Ade Mills Plc\nIjora, Lagos'))
  })
})
