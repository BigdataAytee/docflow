/** Nobody waits for a receipt, and no payment is lost or taken twice (owner, 29 Dec 2026). */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { DocumentRecord, Repositories } from '../data/repositories'
import { createMemoryRepositories } from '../data/repositories/memory/store'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

const BILL: DocumentRecord = {
  id: 'i1', companyId: DEV_COMPANY_ID, type: 'invoice', status: 'issued', currency: 'NGN', issueDate: '2026-12-01', issuedReference: 'INV-0009', customerId: 'cus_1', totalMinor: 10_000_00,
  lineItems: [{ id: 'l1', description: 'Hydraulic hose', quantityMilli: 1_000, unitPriceMinor: 10_000_00, taxable: false }],
  frozenLabels: { printedTitle: 'INVOICE', partyLabel: 'Bill to', signatureCaption: 'Signature', language: 'en' },
}
function open(change: (repositories: Repositories) => Partial<Repositories>) {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'cus_1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Okoro & Sons', labels: [] })
  state.documents.push(BILL)
  const repositories = createMemoryRepositories(state)
  render(<App repositories={{ ...repositories, ...change(repositories) }} companyId={DEV_COMPANY_ID} router="memory" initialPath="/doc/i1" />)
  return state
}
const closing = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
const pay = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Record a payment' }))
  await user.click(await screen.findByRole('button', { name: 'Record it' }))
}

describe('a payment on an invoice', () => {
  it('is said to be saved as soon as it is, with its receipt still to come', async () => {
    const user = userEvent.setup()
    let answer = (): void => undefined
    const slow = new Promise<void>((done) => (answer = done))
    const state = open(({ documents }) => ({ documents: { ...documents, createDraft: async (...given) => (await slow, documents.createDraft(...given)) } }))
    await pay(user)
    expect(await screen.findByText('Payment saved')).toBeInTheDocument()
    expect(screen.getByText('Making the receipt…')).toBeInTheDocument()
    expect(state.payments).toHaveLength(1)
    // Nor can the page be closed on it without being asked.
    expect(closing()).toBe(true)
    // Undone at once: its receipt is waited for, and goes with it.
    await user.click(screen.getByRole('button', { name: 'Cancel payment' }))
    const asked = within(await screen.findByRole('dialog'))
    fireEvent.change(asked.getByRole('textbox', { name: /^Type/ }), { target: { value: 'INV-0009' } })
    fireEvent.change(asked.getByRole('textbox', { name: /^Why/ }), { target: { value: 'Typed twice' } })
    await user.click(asked.getByRole('button', { name: 'Cancel payment' }))
    answer()
    await waitFor(() => expect(state.payments).toHaveLength(2))
    await waitFor(() => expect(state.documents.find(({ type }) => type === 'receipt')?.status).toBe('void'))
    expect(closing()).toBe(false)
  })

  it('that nobody answered says so, and tried again is still one', async () => {
    const user = userEvent.setup()
    let tries = 0
    const state = open(({ payments }) => ({
      payments: {
        ...payments,
        // It arrived, and the answer was lost.
        record: async (...given) => {
          const kept = await payments.record(...given)
          if ((tries += 1) === 1) throw new Error('the connection timed out')
          return kept
        },
      },
    }))
    await pay(user)
    expect(await screen.findByText('The payment was not saved: the connection timed out')).toBeInTheDocument()
    expect(screen.queryByText('Payment saved')).toBeNull()
    await pay(user)
    expect(await screen.findByText('Payment saved')).toBeInTheDocument()
    expect(tries).toBe(2)
    expect(state.payments).toHaveLength(1)
  })
})
