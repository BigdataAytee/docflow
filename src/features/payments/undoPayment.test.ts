/** Taking a mistaken payment back, and what goes with it (§K, Rule #3). */
import { describe, expect, it } from 'vitest'

import type { Payment } from '../../domain/payments/ledger'
import { reversalOf } from '../../domain/payments/ledger'
import { money } from '../../domain/money/money'
import { planUndo } from './undoPayment'

const paid = (id: string, day: string, invoiceId: string): Payment => ({
  id,
  customerId: 'c',
  amount: money('NGN', 100),
  paidAt: `2026-12-${day}T10:00:00Z`,
  method: 'cash',
  source: 'manual',
  allocations: [{ id: `${id}:a`, paymentId: id, invoiceId, amount: money('NGN', 100) }],
})
const bill = (id: string, more: object = {}) => ({ id, type: 'invoice', status: 'issued', ...more })
const receipt = (id: string, paymentId: string, status = 'issued') => ({ id, type: 'receipt', status, paymentId })

const original = bill('inv')
const first = bill('bal1', { billsBalanceOfId: 'inv' })
const second = bill('bal2', { billsBalanceOfId: 'inv', supersedesId: 'bal1' })
const p1 = paid('p1', '01', 'inv')
const p2 = paid('p2', '02', 'bal1')

describe('planUndo', () => {
  it('cancels the receipt and the bill for what was left', () => {
    expect(planUndo(p1, [original, first, receipt('r1', 'p1')], [p1])).toEqual({
      kind: 'undo', cancel: ['r1', 'bal1'], discard: [],
    })
  })

  it('takes the latest first, and names what stands in the way', () => {
    const all = [original, first, second, receipt('r1', 'p1'), receipt('r2', 'p2')]
    expect(planUndo(p1, all, [p1, p2])).toEqual({ kind: 'blocked', by: 'bal1' })
    expect(planUndo(p2, all, [p1, p2])).toEqual({ kind: 'undo', cancel: ['r2', 'bal2'], discard: [] })
  })

  it('is free again once the later one has been undone', () => {
    const undone = reversalOf(p2, 'x', '2026-12-03T10:00:00Z')
    const all = [original, first, { ...second, status: 'void' }, receipt('r1', 'p1')]
    expect(planUndo(p1, all, [p1, p2, undone]).kind).toBe('undo')
  })

  it('leaves the bill the payment settled, and throws away a receipt never issued', () => {
    expect(planUndo(p2, [original, first, receipt('r2', 'p2', 'draft')], [p1, p2])).toEqual({
      kind: 'undo', cancel: [], discard: ['r2'],
    })
  })
})
