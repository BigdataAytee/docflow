/**
 * HOW THINGS STAND TODAY (owner, 1 Jan 2027): what is waiting, and how long the
 * oldest of it has waited. Home says it and the lists are filtered by it, out of
 * this one answer, so a number and the list behind it cannot disagree. Worked out
 * from the records each time and kept nowhere.
 */
import type { CreditNoteRecord, DocumentRecord, Payment } from '../data/repositories'
import { addDays, localDay } from '../domain/dates/calendar'
import { awaitingDelivery } from '../domain/deliveries/ledger'
import { type CurrencyCode, type Money, add, zero } from '../domain/money/money'
import { effectivePayments, invoiceOutstanding } from '../domain/payments/ledger'
import { cameAt } from '../domain/requests/came'
import type { RequestRecord } from '../domain/requests/types'
import { outstandingByCurrency, receivedThisMonth } from '../features/home/stats'
import { displayStatus, statDocuments, totalOf } from './derive'
import type { Jobs } from './useJobs'

/** Some of one thing, and the day the oldest of them began to wait. */
export interface Waiting {
  readonly ids: ReadonlySet<string>
  readonly since?: string
}
export type Amounts = ReadonlyMap<CurrencyCode, Money>

/** Null, anywhere here, is that nobody knows: never that there is none. */
export interface Standing {
  readonly dueToday: Waiting | null
  readonly dueTomorrow: Waiting | null
  /** Asked for by a day that has gone, and not quoted. */
  readonly late: Waiting | null
  readonly unquoted: Waiting | null
  /** Purchase orders with no bill yet. */
  readonly toBill: Waiting | null
  readonly unanswered: Waiting | null
  readonly toDeliver: Waiting | null
  readonly overdue: Waiting | null
  /** Every bill with something left on it. */
  readonly owing: Waiting | null
  readonly owed: Amounts | null
  readonly owedLate: Amounts | null
  readonly received: Amounts | null
  readonly receivedToday: Amounts | null
  /** Nothing has ever been put in. */
  readonly isNew: boolean
}

export interface StandingInput {
  readonly requests: readonly RequestRecord[]
  readonly orders: readonly RequestRecord[]
  readonly documents: readonly DocumentRecord[] | null
  /** Null where either the payments or the credits could not be read. */
  readonly payments: readonly Payment[] | null
  /** What came in, where the payments were read, whatever became of the credits. */
  readonly taken: readonly Payment[] | null
  readonly creditNotes: readonly CreditNoteRecord[]
  readonly jobs: Jobs
  readonly today: string
}

const waiting = (rows: readonly { readonly id: string; readonly on?: string | undefined }[]): Waiting => {
  const [since] = rows.flatMap(({ on }) => (on ? [localDay(on)] : [])).sort()
  return { ids: new Set(rows.map(({ id }) => id)), ...(since === undefined ? {} : { since }) }
}

/** What came in on one day, by the company's own calendar. */
export const takenOn = (payments: readonly Payment[], day: string): readonly Payment[] => effectivePayments(payments).filter(({ paidAt }) => localDay(paidAt) === day)

/** Offers that are out and nobody has said yes or no to. */
function unanswered({ documents, payments, creditNotes, jobs, today }: StandingInput & { readonly documents: readonly DocumentRecord[] }): readonly DocumentRecord[] {
  const answered = new Set(documents.flatMap(({ status, convertedFromId }) => (status === 'void' || convertedFromId === undefined ? [] : [convertedFromId])))
  // An order that came in for it is a yes.
  for (const { quotation } of jobs.work?.values() ?? []) if (quotation !== undefined) answered.add(quotation.id)
  return documents.filter((document) => document.type === 'quotation' && !answered.has(document.id) && ['issued', 'sent'].includes(displayStatus(document, payments, today, creditNotes, documents)))
}

export function standingOf(input: StandingInput): Standing {
  const { requests, orders, documents, payments, taken, creditNotes, jobs, today } = input
  const toQuote = jobs.jobs === null ? null : jobs.jobs.flatMap((job) => (job.kind === 'answer' ? [job.request] : []))
  const bills = jobs.jobs === null ? null : jobs.jobs.flatMap((job) => (job.kind === 'invoice' ? [job.work.order] : []))
  const asked = (is: (day: string) => boolean): Waiting | null =>
    toQuote === null ? null : waiting(toQuote.filter(({ deadlineAt }) => deadlineAt && is(localDay(deadlineAt))).map(({ id, deadlineAt }) => ({ id, on: deadlineAt })))
  const came = (rows: readonly RequestRecord[] | null): Waiting | null => (rows === null ? null : waiting(rows.map((row) => ({ id: row.id, on: cameAt(row) }))))

  const stats = documents === null ? null : statDocuments(documents)
  const left = (document: DocumentRecord): Money => invoiceOutstanding(document.id, totalOf(document), payments ?? [], creditNotes)
  const superseded = new Set((stats ?? []).flatMap(({ id, balanceSuperseded }) => (balanceSuperseded === true ? [id] : [])))
  const owing = documents === null || payments === null ? null : documents.filter((each) => each.type === 'invoice' && each.status !== 'draft' && each.status !== 'void' && !superseded.has(each.id) && left(each).minor > 0)
  const overdue = owing?.filter(({ dueDate }) => dueDate !== undefined && dueDate < today) ?? null
  const late = new Map<CurrencyCode, Money>()
  for (const each of overdue ?? []) late.set(each.currency, add(late.get(each.currency) ?? zero(each.currency), left(each)))
  const now = new Map<CurrencyCode, Money>()
  for (const { amount } of takenOn(taken ?? [], today)) now.set(amount.currency, add(now.get(amount.currency) ?? zero(amount.currency), amount))

  return {
    dueToday: asked((day) => day === today),
    dueTomorrow: asked((day) => day === addDays(today, 1)),
    late: asked((day) => day < today),
    unquoted: came(toQuote),
    toBill: came(bills),
    unanswered: documents === null ? null : waiting(unanswered({ ...input, documents }).map(({ id, issueDate }) => ({ id, on: issueDate }))),
    toDeliver: documents === null ? null : waiting(awaitingDelivery(documents).map(({ order }) => ({ id: order.id, on: order.issueDate }))),
    overdue: overdue === null ? null : waiting(overdue.map(({ id, dueDate }) => ({ id, on: dueDate }))),
    owing: owing === null ? null : waiting(owing.map(({ id, issueDate }) => ({ id, on: issueDate }))),
    owed: stats === null || payments === null ? null : outstandingByCurrency(stats, payments, creditNotes),
    owedLate: overdue === null ? null : late,
    received: taken === null ? null : receivedThisMonth(taken, today),
    receivedToday: taken === null ? null : now,
    isNew: documents?.length === 0 && jobs.jobs !== null && requests.length === 0 && orders.length === 0,
  }
}
