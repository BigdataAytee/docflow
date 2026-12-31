import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { CompanyProvider } from '../../app/context'
import { createMemoryRepositories, emptyState } from '../../data/repositories'
import { quotationFromRequest } from '../../domain/requests/convert'
import type { RequestRecord } from '../../domain/requests/types'
import type { DocumentDraft } from './builder'
import { ItemsStep } from './ItemsStep'

const FULL = 'PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,CURRENT 9.5A,POTENTIAL 220VAC,PHASE QUANTITY SINGLE,FREQUENCY 50HZ'
const enquiry: RequestRecord = {
  id: 'r', companyId: 'co_1', number: 'REQ-0001', receivedAt: '2026-12-01', changedAt: '2026-12-01', pages: [],
  lineItems: [{ description: FULL, quantityMilli: 1_000 }],
}

function Step() {
  const [draft, setDraft] = useState<DocumentDraft>({ type: 'quotation', currency: 'NGN', lineItems: quotationFromRequest(enquiry, { currency: 'NGN' }).lineItems })
  return <ItemsStep draft={draft} enquiry={enquiry} onChange={(patch) => setDraft((was) => ({ ...was, ...patch }))} onRemember={() => undefined} onOpenCatalogue={() => undefined} />
}

it('shows an enquiry’s items by short names, and every word when asked', async () => {
  render(
    <CompanyProvider companyId="co_1" repositories={createMemoryRepositories(emptyState())} profile={{ locale: 'EN-NG' }} language="en">
      <Step />
    </CompanyProvider>,
  )
  expect(screen.getByText('Sewage centrifugal pump unit 220VAC 9.5A')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Use the full wording' }))
  expect(screen.getByText(FULL)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Use short names' }))
  expect(screen.queryByText(FULL)).toBeNull()
})
