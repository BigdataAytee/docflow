/**
 * COUNTED, ADDED UP AND RANKED BY THE APP (owner, 2 Jan 2027: "I should be able
 * to ask it anything on the app"). "What is asked for most" has no record of its
 * own: without this the assistant opened the requests one at a time until it had
 * used up its turns. One call answers it, over every record there is, and no
 * figure in it is the model's.
 */
import type { DocumentRecord, Payment } from '../../data/repositories'
import { inTheBook } from '../../domain/customers/former'
import { localDay } from '../../domain/dates/calendar'
import { type CurrencyCode, type Money, add, money, mulDivRoundHalfUp, sum } from '../../domain/money/money'
import { lineTotal } from '../../domain/money/totals'
import { QUANTITY_SCALE } from '../../domain/documents/types'
import { effectivePayments } from '../../domain/payments/ledger'
import { nameOf } from '../../domain/requests/naming'
import { partNumberOf } from '../../domain/requests/partNumber'
import { isMakers } from '../../domain/requests/plainly'
import { titleOf } from '../../domain/requests/title'
import type { RequestRecord } from '../../domain/requests/types'
import { paymentBehaviour } from '../../features/customers/balance'
import { formatMoney } from '../../features/customers/formatMoney'
import { likeness, paperOf } from '../../features/requests/already'
import { itemsOf } from '../../features/requests/details'
import { matchCustomer } from '../../features/requests/ingest'
import { fold } from '../../features/requests/match'
import { billedInvoices, customerNames, shownTotalOf } from '../derive'
import { jobsOf } from '../useJobs'
import { type Bench, type Looking, MOST, NotLikeThat, type Tools } from './bench'

export interface ReportAsked {
  readonly of: 'requests' | 'purchase_orders' | 'quotations' | 'invoices' | 'receipts' | 'waybills' | 'payments' | 'expenses'
  readonly by: 'item' | 'customer' | 'month' | 'kind' | 'each'
  readonly rank?: 'times' | 'quantity' | 'value'
  readonly order?: 'most' | 'least' | 'newest' | 'oldest'
  readonly customer?: string
  readonly item?: string
  readonly from?: string
  readonly to?: string
}

interface Line {
  /** What makes two of them the same goods. */
  readonly key: string
  readonly name: string
  readonly part?: string | undefined
  readonly quantityMilli: number
  readonly unit?: string | undefined
  readonly value?: Money | undefined
}
/** One paper, payment or expense, whatever it was kept as. */
interface Entry {
  readonly id: Readonly<Record<string, string>>
  readonly number: string
  readonly on: string
  readonly who: string
  readonly customerId?: string | undefined
  readonly kind: string
  readonly value?: Money | undefined
  readonly lines: readonly Line[]
}
interface Group {
  readonly key: string
  readonly name: string
  readonly part?: string | undefined
  readonly customerId?: string | undefined
  readonly entries: Set<Entry>
  quantityMilli: number
  readonly units: Set<string>
  readonly values: Money[]
  readonly names: Set<string>
}

const UNKNOWN = 'not known'
const TYPES = { quotations: 'quotation', invoices: 'invoice', receipts: 'receipt', waybills: 'waybill' } as const
/** Enough to answer with, and no catalogue. */
const ROWS = 15

/** Tyre and tyres, and tire, are one word. */
const word = (said: string): string => {
  const one = fold(said).tight.replace(/^tyre/, 'tire')
  return one.length > 3 && !/\d/.test(one) ? one.replace(/(?<=ch|sh|ss|x)es$|(?<!s)s$/, '').replace(/ie$/, 'y') : one
}
const wordsOf = (said: string): string[] => (said.match(/[\p{L}\p{N}][\p{L}\p{N}./-]*/gu) ?? []).map(word).filter((each) => each !== '')

/** "Solid tire 150/60-8" is a tire, and "Brake shoe for forklift" a shoe: what the thing is, whatever its size or number. */
function sortOf(name: string): string | undefined {
  const head = name.split(/,|;|\(|\b(?:for|with|to suit|of)\b|P\/N/i)[0] ?? ''
  return head.split(/\s+/).filter((each) => /^\p{L}[\p{L}'-]{2,}$/u.test(each)).map(word).at(-1)
}

function lineOf(line: Parameters<typeof nameOf>[0], rest: Omit<Line, 'key' | 'name' | 'part'>): Line {
  const part = partNumberOf(line)
  const name = nameOf(line)
  // A buyer's own store code says nothing of the thing, and the next buyer has another.
  const isIts = part !== undefined && (part.isLabelled || isMakers(part.number))
  return { ...rest, key: isIts ? `#${fold(part.number).tight}` : wordsOf(name).join(' '), name, part: part?.number }
}

/** The same one put in twice is one (nineteenth amendment). */
function once(requests: readonly RequestRecord[]): readonly RequestRecord[] {
  const kept: RequestRecord[] = []
  for (const each of requests) if (!kept.some((other) => likeness(paperOf(other), paperOf(each)) === 'same')) kept.push(each)
  return kept
}

const totals = (values: readonly Money[]): Money[] => {
  const by = new Map<CurrencyCode, Money>()
  for (const each of values) by.set(each.currency, by.has(each.currency) ? add(by.get(each.currency) as Money, each) : each)
  return [...by.values()]
}

export function countingTools(bench: Bench, { referenceOf, statusOf, currency, day, known }: Looking): Tools {
  const entriesOf = (of: ReportAsked['of']): readonly Entry[] => {
    const { customers, documents, payments, expenses, requests, orders } = bench.now()
    const names = customerNames(customers)
    const from = (customerId: string | undefined, said?: string): Pick<Entry, 'who' | 'customerId'> => {
      const id = customerId ?? matchCustomer(said, customers)?.id
      return { who: names.get(id ?? '') ?? (said?.trim() || UNKNOWN), customerId: id }
    }
    if (of === 'payments')
      return effectivePayments(payments).map((payment: Payment) => ({
        id: {}, number: payment.reference ?? '', on: localDay(payment.paidAt), ...from(payment.customerId), kind: payment.method ? payment.method.replaceAll('_', ' ') : UNKNOWN, value: payment.amount, lines: [],
      }))
    if (of === 'expenses') return expenses.map((each) => ({ id: {}, number: each.description, on: localDay(each.spentOn), who: UNKNOWN, kind: each.category || 'no category', value: each.amount, lines: [] }))
    if (of === 'requests' || of === 'purchase_orders') {
      const { work, jobs } = jobsOf(orders, requests, documents)
      const toQuote = new Set((jobs ?? []).flatMap((job) => (job.kind === 'answer' ? [job.request.id] : [])))
      // A PDF and a photograph of one order are one.
      const each = of === 'requests' ? requests : orders.filter(({ id }) => (work?.get(id)?.one ?? id) === id)
      return once(each).map((request) => {
        const done = work?.get(request.id)
        const kind = of === 'requests' ? (toQuote.has(request.id) ? 'not quoted' : 'quoted or ordered') : done?.finished === true || (done?.invoice.step === 'done' && done.waybill.step === 'done') ? 'done' : 'still to be done'
        return {
          id: { request_id: request.id }, number: titleOf(request), on: localDay(request.receivedAt), ...from(request.customerId ?? done?.of?.customerId, request.buyerName ?? done?.of?.buyerName), kind,
          lines: itemsOf(request).map((line) => lineOf(line, { quantityMilli: line.quantityMilli, unit: line.unit })),
        }
      })
    }
    // Sent to somebody. A draft is a thought, a cancelled one is taken back, and a bill for the rest of another has its goods and its money again.
    const counts = (each: DocumentRecord): boolean => each.type === TYPES[of] && each.status !== 'draft' && each.status !== 'void' && each.billsBalanceOfId === undefined
    return documents.filter(counts).map((document) => {
      const value = shownTotalOf(document)
      return {
        id: { document_id: document.id }, number: referenceOf(document), on: document.issueDate ?? '', ...from(document.customerId), kind: statusOf(document), value: value ?? undefined,
        lines: document.lineItems.map((line) =>
          lineOf(line, { quantityMilli: line.quantityMilli, unit: line.unit, value: line.unitPriceMinor === undefined ? undefined : lineTotal(document.currency, line) })),
      }
    })
  }

  const inWords = (values: readonly Money[]): string | undefined => (values.length === 0 ? undefined : totals(values).map((each) => formatMoney(each)).join(' and '))
  /** In the business's own money. Another is never added to it, or ranked as if it were. */
  const worth = (values: readonly Money[]): number => sum(values.filter((each) => each.currency === currency()), currency()).minor
  const counted = (milli: number, units: ReadonlySet<string>): string | undefined => (milli === 0 ? undefined : `${milli / QUANTITY_SCALE}${units.size === 1 ? ` ${[...units][0]}` : ''}`)

  return {
    get_report: ({ of, by, rank, order = 'most', customer, item, from, to }: ReportAsked) => {
      const data = bench.now()
      const [first, last] = [day(from), day(to)]
      const hasLines = !['payments', 'expenses', 'receipts'].includes(of)
      if (!hasLines && (by === 'item' || item !== undefined)) throw new NotLikeThat(`There are no items on ${of}. Use invoices for what was sold.`)
      if (of === 'expenses' && (by === 'customer' || customer !== undefined)) throw new NotLikeThat('An expense has no customer. Use by kind, month or each.')

      let entries = entriesOf(of).filter(({ on }) => (first === undefined || on >= first) && (last === undefined || (on !== '' && on <= last)))
      if (customer !== undefined) {
        const one = data.customers.find(({ id }) => id === customer) ?? matchCustomer(customer, data.customers)
        const { tight } = fold(customer)
        entries = entries.filter((each) => (one !== undefined && each.customerId === one.id) || (tight !== '' && fold(each.who).tight.includes(tight)))
      }
      if (item !== undefined) {
        const wanted = wordsOf(item)
        const has = (line: Line): boolean => {
          const there = `${wordsOf(line.name).join(' ')} ${fold(line.part ?? '').tight}`
          return wanted.length > 0 && wanted.every((each) => there.includes(each))
        }
        entries = entries.flatMap((each) => {
          const lines = each.lines.filter(has)
          const priced = lines.flatMap(({ value }) => value ?? [])
          // What the rest of the paper came to is not what this came to.
          return lines.length === 0 ? [] : [{ ...each, lines, value: priced.length === 0 ? undefined : sum(priced) }]
        })
      }

      const groups = new Map<string, Group>()
      const sorts = new Map<string, Group>()
      const put = (into: Map<string, Group>, key: string, named: Pick<Group, 'name'> & Partial<Pick<Group, 'part' | 'customerId'>>, entry: Entry, lines: readonly Line[], value: readonly Money[]): void => {
        const group = into.get(key) ?? { key, ...named, entries: new Set<Entry>(), quantityMilli: 0, units: new Set<string>(), values: [], names: new Set<string>() }
        into.set(key, group)
        group.entries.add(entry)
        group.values.push(...value)
        for (const line of lines) {
          group.quantityMilli += line.quantityMilli
          if (line.unit) group.units.add(line.unit.toLowerCase())
          group.names.add(line.name)
        }
      }
      for (const entry of entries) {
        const value = entry.value === undefined ? [] : [entry.value]
        if (by === 'item')
          for (const line of entry.lines) {
            const priced = line.value === undefined ? [] : [line.value]
            put(groups, line.key, { name: line.name, part: line.part }, entry, [line], priced)
            const sort = sortOf(line.name)
            if (sort !== undefined) put(sorts, sort, { name: sort }, entry, [line], priced)
          }
        else if (by === 'customer') put(groups, entry.customerId ?? fold(entry.who).tight, { name: entry.who, customerId: entry.customerId }, entry, item === undefined ? [] : entry.lines, value)
        else if (by === 'month') put(groups, entry.on.slice(0, 7), { name: entry.on.slice(0, 7) || 'no date' }, entry, item === undefined ? [] : entry.lines, value)
        else if (by === 'kind') put(groups, entry.kind, { name: entry.kind }, entry, item === undefined ? [] : entry.lines, value)
      }

      const isMoney = entries.some(({ value }) => value !== undefined)
      // The most often is what is asked for most; the dearest is what sold best.
      const ranked = rank ?? (of === 'requests' || of === 'purchase_orders' || of === 'waybills' || !isMoney ? 'times' : 'value')
      const lastOf = (group: Group): string => [...group.entries].reduce((latest, { on }) => (on > latest ? on : latest), '')
      const size = (group: Group): number[] => {
        const by = { times: group.entries.size, quantity: group.quantityMilli, value: worth(group.values) }
        return [by[ranked], by.times, by.quantity]
      }
      const inOrder = (rows: Iterable<Group>): Group[] =>
        [...rows].sort((a, b) => {
          if (order === 'newest') return lastOf(b).localeCompare(lastOf(a))
          if (order === 'oldest') return lastOf(a).localeCompare(lastOf(b))
          const [left, right] = [size(a), size(b)]
          const at = left.findIndex((each, index) => each !== right[index])
          const more = at === -1 ? a.name.localeCompare(b.name) : (right[at] as number) - (left[at] as number)
          return order === 'least' ? -more : more
        })
      const row = (group: Group) => ({
        times: group.entries.size,
        quantity: counted(group.quantityMilli, group.units),
        value: inWords(group.values),
      })
      const whoAsked = (group: Group): string[] => [...new Set([...group.entries].map(({ who }) => who))]
      const invoices = of === 'invoices' && by === 'customer' ? billedInvoices(data.documents) : []

      const isByMonth = by === 'month' && rank === undefined && order === 'most'
      const rows =
        by === 'each'
          ? [...entries]
              .sort((a, b) => {
                const [left, right] = [worth(a.value === undefined ? [] : [a.value]), worth(b.value === undefined ? [] : [b.value])]
                const byDay = b.on.localeCompare(a.on)
                // Only money makes one paper more than another.
                if (order === 'newest' || (!isMoney && order === 'most')) return byDay
                if (order === 'oldest' || !isMoney) return -byDay
                return order === 'most' ? right - left || byDay : left - right || byDay
              })
              .map((each) => ({
                ...each.id, [of === 'expenses' ? 'what' : of === 'payments' ? 'reference' : 'number']: each.number || undefined, date: each.on, customer: of === 'expenses' ? undefined : each.who, kind: each.kind, value: inWords(each.value === undefined ? [] : [each.value]),
              }))
          : (isByMonth ? [...groups.values()].sort((a, b) => b.key.localeCompare(a.key)) : inOrder(groups.values())).map((group) => {
              if (by === 'item') for (const name of group.names) known.add(`${name} ${group.part ?? ''}`)
              const who = whoAsked(group)
              const behaviour = group.customerId === undefined ? null : paymentBehaviour(group.customerId, invoices, data.payments)
              return {
                [by]: group.name,
                ...(by === 'item' ? { part_number: group.part } : {}),
                ...(group.customerId === undefined ? {} : { customer_id: group.customerId }),
                ...row(group),
                ...(by === 'item' ? { customers: who.slice(0, 3), ...(who.length > 3 ? { customers_in_all: who.length } : {}) } : {}),
                ...(by === 'month' ? {} : { last: lastOf(group) }),
                ...(behaviour === null ? {} : { usually_pays: `${Math.abs(behaviour.averageDaysLate)} days ${behaviour.averageDaysLate < 0 ? 'early' : 'late'}` }),
              }
            })

      const shown = by === 'month' || by === 'each' ? MOST : ROWS
      const values = entries.flatMap(({ value }) => value ?? [])
      const [only, ...others] = totals(values)
      const quantity = entries.reduce((sofar, { lines }) => sofar + lines.reduce((all, line) => all + line.quantityMilli, 0), 0)
      const silent = by === 'item' ? entries.filter(({ lines }) => lines.length === 0).length : 0
      const there = new Set(entries.flatMap(({ customerId }) => customerId ?? []))
      const none = by === 'customer' && (order === 'least' || order === 'oldest') && customer === undefined ? inTheBook(data.customers).filter(({ id }) => !there.has(id)) : []
      const bills = new Set(data.documents.flatMap(({ status, convertedFromId }) => (status === 'void' || status === 'draft' || convertedFromId === undefined ? [] : [convertedFromId])))
      return {
        in_all: {
          [of]: entries.length,
          value: inWords(values),
          // One kind of money only: there is no average of two.
          average: only === undefined || others.length > 0 ? undefined : formatMoney(money(only.currency, mulDivRoundHalfUp(only.minor, 1, values.length))),
          quantity: item === undefined ? undefined : counted(quantity, new Set(entries.flatMap(({ lines }) => lines.flatMap(({ unit }) => (unit ? [unit.toLowerCase()] : []))))),
          went_on_to_a_bill_or_delivery: of === 'quotations' ? entries.filter(({ id }) => bills.has(id['document_id'] ?? '')).length : undefined,
        },
        ranked_by: by === 'each' ? undefined : isByMonth ? 'newest month first' : order === 'newest' || order === 'oldest' ? order : `${order} ${ranked}`,
        ...(rows.length > shown ? { shown, rows_in_all: rows.length } : {}),
        rows: rows.slice(0, shown),
        // No two asked for the very same thing, and half of them for tires: this is what says so.
        ...(by === 'item' && groups.size > 1 ? { by_kind_of_goods: inOrder(sorts.values()).slice(0, 10).map((group) => ({ kind: group.name, ...row(group), such_as: [...group.names].slice(0, 3) })) } : {}),
        ...(silent === 0 ? {} : { with_no_items_read_off_them: silent }),
        ...(none.length === 0 ? {} : { customers_with_none: none.length, such_as: none.slice(0, MOST).map(({ name }) => name) }),
      }
    },
  }
}
