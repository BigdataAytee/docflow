/** EVERY FIGURE ON HOME IS THE LIST IT GOES TO, and each age is from the right day (owner, 1 Jan 2027). */
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { DocumentRecord, Payment } from '../data/repositories'
import { createMemoryRepositories } from '../data/repositories/memory/store'
import { addDays, todayIso } from '../domain/dates/calendar'
import { money } from '../domain/money/money'
import type { RequestRecord } from '../domain/requests/types'
import { App } from './App'
import { DEV_COMPANY_ID, devState } from './seed'
import { standingOf } from './standing'
import { jobsOf } from './useJobs'

const TODAY = todayIso()
const ago = (days: number): string => addDays(TODAY, -days)
const paper = (id: string, type: DocumentRecord['type'], more: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id, companyId: DEV_COMPANY_ID, type, status: 'issued', currency: 'NGN', customerId: 'c1', issueDate: ago(2), issuedReference: id.toUpperCase(), totalMinor: 10_000_00,
  lineItems: [{ id: 'l1', description: 'Hose', quantityMilli: 2_000, unitPriceMinor: 5_000_00, taxable: false }],
  frozenLabels: { printedTitle: 'X', partyLabel: 'To', signatureCaption: 'S', language: 'en' }, ...more,
})
const request = (id: string, days: number, more: Partial<RequestRecord> = {}): RequestRecord => ({
  id, companyId: DEV_COMPANY_ID, number: `REQ-${id}`, receivedAt: ago(days), changedAt: ago(days), buyerName: 'Okoro', lineItems: [{ description: `Part ${id}`, quantityMilli: 1000 }], pages: [], ...more,
})
const payment = (id: string, invoice: string, major: number, days = 0, more: Partial<Payment> = {}): Payment =>
  ({ id, companyId: DEV_COMPANY_ID, customerId: 'c1', amount: money('NGN', major * 100), paidAt: new Date(`${ago(days)}T12:00:00`).toISOString(), method: 'cash', source: 'manual', allocations: [{ invoiceId: invoice, amount: money('NGN', major * 100) }], ...more }) as Payment

const REQUESTS = [request('1', 9, { deadlineAt: TODAY }), request('2', 4, { deadlineAt: addDays(TODAY, 1) }), request('3', 6, { deadlineAt: ago(1) }), request('4', 1), request('5', 30, { quotationId: 'quo-made' })]
const DOCUMENTS = [
  paper('quo-open', 'quotation', { issueDate: ago(5) }),
  paper('quo-sent', 'quotation', { status: 'sent', issueDate: ago(3) }),
  paper('quo-made', 'quotation', { issueDate: ago(20) }),
  paper('quo-yes', 'quotation', { status: 'accepted', issueDate: ago(40) }),
  paper('quo-old', 'quotation', { issueDate: ago(60), validUntil: ago(30) }),
  paper('quo-draft', 'quotation', { status: 'draft', issuedReference: null }),
  // Made of an offer, late, and part paid.
  paper('inv-late', 'invoice', { convertedFromId: 'quo-made', issueDate: ago(18), dueDate: ago(7) }),
  paper('inv-soon', 'invoice', { issueDate: ago(4), dueDate: addDays(TODAY, 9) }),
  paper('inv-paid', 'invoice', { issueDate: ago(50), dueDate: ago(45) }),
  paper('inv-void', 'invoice', { status: 'void', dueDate: ago(45) }),
  paper('way-paid', 'waybill', { convertedFromId: 'inv-paid' }),
]
const PAYMENTS = [payment('p1', 'inv-late', 4_000), payment('p2', 'inv-paid', 10_000, 45), payment('p3', 'inv-soon', 1_000), payment('p4', 'inv-soon', 1_000, 0, { reversalOfId: 'p3' })]
const standing = (over: Partial<Parameters<typeof standingOf>[0]> = {}) =>
  standingOf({ requests: REQUESTS, orders: [], documents: DOCUMENTS, payments: PAYMENTS, taken: PAYMENTS, creditNotes: [], jobs: jobsOf([], REQUESTS, DOCUMENTS), today: TODAY, ...over })
const ids = (waiting: { ids: ReadonlySet<string> } | null) => [...(waiting?.ids ?? [])].sort()

describe('what is waiting, and since when', () => {
  const all = standing()
  it.each([
    ['dueToday', ['1'], TODAY],
    ['dueTomorrow', ['2'], addDays(TODAY, 1)],
    ['late', ['3'], ago(1)],
    // From the day it came in, not the day it is wanted.
    ['unquoted', ['1', '2', '3', '4'], ago(9)],
    // From the day the offer went out. One said yes to, billed, out of date or never sent is not waited on.
    ['unanswered', ['quo-open', 'quo-sent'], ago(5)],
    // From the day it was billed.
    ['toDeliver', ['inv-late', 'inv-soon'], ago(18)],
    // From the day the money was due, not the day it was billed.
    ['overdue', ['inv-late'], ago(7)],
    ['owing', ['inv-late', 'inv-soon'], ago(18)],
  ] as const)('%s', (what, which, since) => {
    expect(ids(all[what])).toEqual(which)
    expect(all[what]?.since).toBe(since)
  })
  it('the sums come off the ledger, a payment taken back not in them', () => {
    expect([all.owed, all.owedLate, all.receivedToday].map((sums) => sums?.get('NGN')?.minor)).toEqual([16_000_00, 6_000_00, 4_000_00])
  })
  it('a cancelled waybill is owed again, and an order that came in is an answer', () => {
    const cancelled = DOCUMENTS.map((each) => (each.id === 'way-paid' ? { ...each, status: 'void' as const } : each))
    expect(ids(standing({ documents: cancelled }).toDeliver)).toContain('inv-paid')
    const quoted = [...REQUESTS, request('6', 5, { quotationId: 'quo-open', buyerReference: 'RFQ 0080743' })]
    const order = request('7', 1, { pages: [{ id: 'pg', text: 'PO No: 4500012345\nRef RFQ 0080743', order: {}, addedAt: '' }] })
    const then = standing({ requests: quoted, orders: [order], jobs: jobsOf([order], quoted, DOCUMENTS) })
    expect(ids(then.unanswered)).toEqual(['quo-sent'])
    expect(ids(then.toBill)).toEqual(['7'])
  })
  it('what was not read is not known, never nothing', () => {
    const blind = standing({ documents: null, payments: null, taken: null, jobs: { jobs: null, work: null } })
    expect(Object.entries(blind).filter(([, value]) => value !== null)).toEqual([['isNew', false]])
  })
})

describe('each line, sum and sentence goes to a list of just those', () => {
  const open = (path = '/') => {
    const state = devState()
    state.companies[0] = { ...state.companies[0]!, name: 'Sola Ventures' }
    state.customers.push({ id: 'c1', companyId: DEV_COMPANY_ID, kind: 'company', name: 'Okoro', labels: [] })
    state.requests.push(...REQUESTS)
    state.documents.push(...DOCUMENTS)
    state.payments.push(...PAYMENTS)
    render(<App repositories={createMemoryRepositories(state)} companyId={DEV_COMPANY_ID} router="memory" initialPath={path} />)
  }
  const shown = () => screen.getAllByRole('listitem').filter((row) => row.closest('nav') === null && row.querySelector('button') !== null)
  it.each(['due', 'unquoted', 'unanswered', 'toDeliver', 'overdue'])('%s: as many as it said', async (to) => {
    open()
    await screen.findByRole('region', { name: 'Needs attention' })
    const row = document.querySelector<HTMLElement>(`[data-attention="${to}"]`)
    const said = Number(row?.querySelector('.tabular-nums')?.textContent)
    expect(said).toBeGreaterThan(0)
    await userEvent.click(row as HTMLElement)
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    if (to === 'toDeliver') expect(await screen.findAllByRole('button', { name: /^Invoice INV/ })).toHaveLength(said)
    else {
      await screen.findByRole('button', { name: 'Show all' })
      expect(shown()).toHaveLength(said)
    }
    cleanup()
  })
  it('the money, owed and received', async () => {
    open()
    await userEvent.click(within(await screen.findByLabelText('Owed to you')).getAllByRole('button')[0] as HTMLElement)
    await screen.findByText('Still to be paid')
    expect(shown()).toHaveLength(2)
    cleanup()
    open('/received?show=today')
    expect(await screen.findByRole('heading', { name: 'Received today' })).toBeInTheDocument()
    expect(screen.getByText('₦4K')).toBeInTheDocument()
    expect(shown()).toHaveLength(1)
    await userEvent.click(shown()[0]?.querySelector('button') as HTMLElement)
    expect(await screen.findAllByText('INV-LATE')).not.toHaveLength(0)
  })
  it('the sentence', async () => {
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'One quote due today.' }))
    expect(await screen.findByRole('heading', { name: 'Due today' })).toBeInTheDocument()
    expect(shown()).toHaveLength(1)
  })
})
