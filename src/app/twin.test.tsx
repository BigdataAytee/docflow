/** A document just like one that is here is asked about before it is issued (owner, 30 Dec 2026). */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { createMemoryRepositories } from '../data/repositories'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'

const TODAY = '2026-12-30'
function open(qty = 2000) {
  const state = devState()
  const [company] = state.companies
  if (company !== undefined) state.companies[0] = { ...company, name: 'Sola Ventures' }
  state.customers.push({ id: 'k', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Ade Stores', labels: [] })
  const one = (id: string, status: string, quantityMilli: number) => ({
    id, companyId: DEV_COMPANY_ID, type: 'quotation', status, customerId: 'k', currency: 'NGN', issuedReference: status === 'draft' ? null : 'QUO-0001', frozenLabels: null, totalMinor: 0, issueDate: TODAY,
    lineItems: [{ id: `l${id}`, description: 'Cement', quantityMilli, unitPriceMinor: 5000, taxable: false }],
  })
  state.documents.push(...([one('first', 'issued', 2000), one('again', 'draft', qty)] as never[]))
  const repositories = createMemoryRepositories(state)
  render(<App repositories={repositories} companyId={DEV_COMPANY_ID} router="memory" initialPath="/edit/again" />)
  return async () => (await repositories.documents.listByType(DEV_COMPANY_ID, 'quotation')).find(({ id }) => id === 'again')?.status
}
const save = async () => {
  await screen.findByRole('button', { name: 'Next' })
  for (let step = 0; step < 6 && screen.queryByRole('button', { name: 'Next' }) !== null; step += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Save/ }))
}

describe('Guard: one document is not issued twice without being asked about', () => {
  it('asks, and issues it only for whoever says so', async () => {
    const status = open()
    await save()
    await screen.findByRole('dialog', { name: 'You already have this one: QUO-0001' })
    expect(await status()).toBe('draft')
    fireEvent.click(screen.getByRole('button', { name: 'Issue this one too' }))
    await waitFor(async () => expect(await status()).toBe('issued'))
  })
  it('says nothing of one that differs', async () => {
    const status = open(3000)
    await save()
    await waitFor(async () => expect(await status()).toBe('issued'))
  })
})
