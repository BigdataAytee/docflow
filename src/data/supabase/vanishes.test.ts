/** A database that has not had 0045 run on it: everything there was still works. */
import { describe, expect, it } from 'vitest'

import { money } from '../../domain/money/money'
import { createBinRepository, createPeopleRepository } from './bin'
import { createDocumentRepository } from './documents'
import { harness } from './harness'
import { createPaymentRepository } from './payments'

const row = {
  id: 'doc_1', company_id: 'co_1', type: 'waybill', status: 'issued', currency: 'NGN', line_items: [], total_minor: 0, version: 3,
  issued_reference: 'WAY-1', frozen_labels: { printedTitle: 'WAYBILL', partyLabel: 'For', signatureCaption: 'Signed', language: 'en' },
}
const ctx = { idempotencyKey: 'k', reason: 'Truck broke down' }

describe('Before the migration is run', () => {
  it('still cancels, without the reason there is nowhere for', async () => {
    const h = harness([[row], { error: { message: "Could not find the 'cancel_reason' column of 'documents' in the schema cache", code: 'PGRST204' } }, [{ ...row, status: 'void' }]])
    const after = await createDocumentRepository(h.db).transition('doc_1', 'void', ctx)
    expect(after.status).toBe('void')
    expect(h.call(1).body).toMatchObject({ status: 'void', cancel_reason: 'Truck broke down' })
    expect(h.call(2).body).not.toHaveProperty('cancel_reason')
  })

  it('does not cancel a second time over any other refusal', async () => {
    const h = harness([[row], { error: { message: 'Only the owner can cancel this' } }])
    await expect(createDocumentRepository(h.db).transition('doc_1', 'void', ctx)).rejects.toThrow(/Only the owner/)
    expect(h.calls).toHaveLength(2)
  })

  it('says the Bin and the people cannot be read, and never that they are empty', async () => {
    const gone = (table: string) => ({ error: { message: `Could not find the table 'public.${table}' in the schema cache`, code: 'PGRST205' } })
    await expect(createBinRepository(harness([gone('bin')]).db, () => Promise.resolve()).list('co_1')).rejects.toThrow()
    await expect(createBinRepository(harness([gone('activity')]).db, () => Promise.resolve()).activity('co_1')).rejects.toThrow()
    await expect(createPeopleRepository(harness([gone('staff_invites')]).db).asked('co_1')).rejects.toThrow()
  })
})

describe('Putting a payment on its bill', () => {
  const allocations = [{ id: 'a', paymentId: 'p', invoiceId: 'inv_1', amount: money('NGN', 500) }]

  it('is one step, with the reason, once the migration is run', async () => {
    const payment = { id: 'p2', customer_id: 'c', currency: 'NGN', amount_minor: 500, paid_at: '2027-01-01T00:00:00Z', method: 'cash', source: 'manual' }
    const h = harness([{ json: { payment, allocations: [{ id: 'a2', payment_id: 'p2', invoice_id: 'inv_1', amount_minor: 500 }] } }])
    const moved = await createPaymentRepository(h.db).move?.('p', allocations, { idempotencyKey: 'k', reason: 'Put on INV-1' })
    expect(h.calls).toHaveLength(1)
    expect(h.call(0).body).toEqual({ p_payment: 'p', p_idempotency_key: 'k', p_allocations: [{ invoice_id: 'inv_1', amount_minor: 500 }], p_reason: 'Put on INV-1' })
    expect(moved?.allocations[0]?.invoiceId).toBe('inv_1')
  })

  it('says in the words the app looks for that there is no such step yet', async () => {
    const h = harness([{ error: { message: 'Could not find the function public.move_payment in the schema cache', code: 'PGRST202' } }])
    await expect(createPaymentRepository(h.db).move?.('p', allocations, { idempotencyKey: 'k' })).rejects.toThrow(/could not find the function/i)
  })
})
