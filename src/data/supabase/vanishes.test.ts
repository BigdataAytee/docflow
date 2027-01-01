/** A database that has not had 0045 run on it: everything there was still works. */
import { describe, expect, it } from 'vitest'

import { createBinRepository, createPeopleRepository } from './bin'
import { createDocumentRepository } from './documents'
import { harness } from './harness'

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
