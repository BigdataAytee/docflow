/** The tools that look. They answer from the records and change nothing. */
import { partNumberOf } from '../../domain/requests/partNumber'
import { addDays, localDay, monthStart } from '../../domain/dates/calendar'
import { awaitingDelivery, isConfirmed, ordersOf } from '../../domain/deliveries/ledger'
import { QUANTITY_SCALE, carriesMoney } from '../../domain/documents/types'
import { type Money, add, isPositive, money } from '../../domain/money/money'
import { receivedByCurrency } from '../../domain/payments/ledger'
import { type RequestLine, type RequestRecord, reliedOn } from '../../domain/requests/types'
import { type DocumentCard, type PastPrice, draftFrom } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { inOutKept } from '../../features/analytics/inOutKept'
import { outstandingByCurrency } from '../../features/home/stats'
import { fold, matchRequest } from '../../features/requests/match'
import { offeredOn } from '../../features/requests/details'
import { search } from '../../features/search'
import { billedInvoices, customerNames, shownTotalOf, statDocuments } from '../derive'
import { searchIndexOf } from '../useSearchIndex'
import { type Part, pastPrices } from './past'

import { type Bench, type Looking, type Tools, MOST } from './bench'
import { cameAt } from '../../domain/requests/came'
import { titleOf } from '../../domain/requests/title'
import { isOrder, together } from '../../domain/requests/order'
import { orderLinks } from '../../domain/requests/orderMatch'
import { jobsOf } from '../useJobs'
import { saidOf } from '../../features/jobs/words'

const MOST_PRICES = 5

/** The number to quote it by, and the buyer's own code beside it where that is another. */
const numbersOf = (line: RequestLine): { readonly part_number?: string; readonly buyers_code?: string } => {
  const part = partNumberOf(line)
  const code = line.itemNumber?.trim() ?? ''
  return { ...(part === undefined ? {} : { part_number: part.number }), ...(part === undefined || code === '' || code === part.number ? {} : { buyers_code: code }) }
}

export function readingTools(bench: Bench, looking: Looking): Tools {
  const { profile } = bench
  const { known, ordersRead, referenceOf, find, findDocument, numbered, documentRow, owedOn, balancesOf, currency, day } = looking
  const priceRow = (price: PastPrice) => ({
    document_id: price.documentId,
    line_id: price.lineId,
    unit_price: formatMoney(money(currency(), price.unitPriceMinor)),
    line: price.description,
    document: price.reference === '' ? 'last price of a saved item' : price.reference,
    customer: price.customer,
    date: price.on,
  })

  /** An order and its request, each naming the other. */
  const linksOf = (record: RequestRecord): Record<string, unknown> => {
    const { orders, requests, documents } = bench.now()
    const { matches, ordersOf } = orderLinks(orders, requests, documents)
    if (!isOrder(record)) return ordersOf.has(record.id) ? { purchase_orders: ordersOf.get(record.id)?.map((order) => ({ request_id: order.id, number: titleOf(order) })) } : {}
    const of = requests.find(({ id }) => id === matches.get(record.id)?.of)
    const work = jobsOf(orders, requests, documents).work?.get(record.id)
    const paper = (kind: 'invoice' | 'waybill') => {
      const document = work?.[kind].document
      return work === undefined ? undefined : { state: saidOf(kind, work, bench.strings, profile), ...(document === undefined ? {} : { document_id: document.id, number: referenceOf(document) }) }
    }
    return { is: 'purchase order', for_request: of === undefined ? 'not known' : { request_id: of.id, number: titleOf(of) }, invoice: paper('invoice'), waybill: paper('waybill'), ...(work?.finished === true ? { said_to_be_done: true } : {}) }
  }

  const readDocument = (document_id: string) => {
    const { requests } = bench.now()
    const document = findDocument(document_id, 'document')
    const priced = carriesMoney(document.type)
    const owed = owedOn(document)
    for (const line of document.lineItems) known.add(line.description)
    return {
      ...documentRow(document),
      lines: document.lineItems.map((line, at) => ({
        line: at + 1,
        line_id: line.id,
        description: line.description,
        quantity: line.quantityMilli / QUANTITY_SCALE,
        unit: line.unit,
        unit_price: !priced || line.unitPriceMinor === undefined ? undefined : formatMoney(money(document.currency, line.unitPriceMinor)),
      })),
      terms: document.terms,
      valid_until: document.validUntil,
      due: document.dueDate,
      discount_percent: document.discountRatePpm ? document.discountRatePpm / 10_000 : undefined,
      design: document.templateId,
      [document.type === 'waybill' ? 'delivered_to' : 'addressed_to']: document.deliveryAddress === '' ? undefined : document.deliveryAddress,
      driver: document.driverName,
      vehicle: document.vehicleNumber,
      dispatch_date: document.dispatchDate,
      expected_date: document.expectedDate,
      still_owed: owed === null ? undefined : formatMoney(owed),
      request: requests.filter((request) => request.quotationId === document.id).map(titleOf)[0],
    }
  }
  /** As it stands on the screen, not saved. */
  const cardRow = (card: DocumentCard) => {
    const draft = draftFrom(card, '')
    const total = shownTotalOf(draft)
    return {
      card: card.id,
      type: card.type,
      customer: card.newCustomer?.name ?? customerNames(bench.now().customers).get(card.customerId ?? ''),
      customer_address: card.customerAddress,
      lines: draft.lineItems.map((line, at) => ({
        line: at + 1,
        description: line.description,
        quantity: line.quantityMilli / QUANTITY_SCALE,
        unit: line.unit,
        unit_price: line.unitPriceMinor === undefined ? undefined : formatMoney(money(card.currency, line.unitPriceMinor)),
      })),
      markup_percent: card.markupPpm === 0 ? undefined : card.markupPpm / 10_000,
      discount_percent: card.discountRatePpm === undefined ? undefined : card.discountRatePpm / 10_000,
      design: card.templateId,
      date: card.issueDate,
      terms: card.terms,
      valid_until: card.validUntil,
      due: card.dueDate,
      [card.type === 'waybill' ? 'delivered_to' : 'addressed_to']: card.deliveryAddress,
      driver: card.driverName,
      vehicle: card.vehicleNumber,
      dispatch_date: card.dispatchDate,
      expected_date: card.expectedDate,
      corrected_copy_of: card.corrects === undefined ? undefined : referenceOf(card.corrects.original),
      total: total === null ? undefined : formatMoney(total),
      status: 'not saved',
    }
  }

  return {
    search_records: ({ query = '', kinds, document_type, from, to }: { query?: string; kinds?: string[]; document_type?: string; from?: string; to?: string }) => {
      const data = bench.now()
      const names = customerNames(data.customers)
      const asked = query.trim()
      const [first, last] = [day(from), day(to)]
      const wanted = new Set<string>(document_type === undefined ? (kinds ?? ['document', 'request', 'customer', 'item']) : ['document'])
      const orders = new Set(wanted.has('request') ? [] : wanted.has('purchase_order') ? data.orders.map(({ id }) => id) : [])
      const entries = searchIndexOf(data, names, profile).filter((entry) => wanted.has(entry.kind) || orders.has(entry.id))
      const lines = new Map(data.documents.map((document) => [document.id, fold(document.lineItems.map((line) => line.description).join('\n')).tight]))
      const matching = (text: string) => {
        const { tight } = fold(text)
        const hits = new Set(search(entries, text, entries.length).map((entry) => `${entry.kind}:${entry.id}`))
        return entries.filter(
          (entry) => hits.has(`${entry.kind}:${entry.id}`) || (tight.length > 2 && entry.kind === 'document' && (lines.get(entry.id) ?? '').includes(tight)),
        )
      }
      let hits = asked === '' ? entries : matching(asked)
      // The words together first; then every one of them, wherever each is.
      if (hits.length === 0 && /\s/.test(asked)) {
        const each = asked.split(/\s+/).map((word) => new Set(matching(word)))
        hits = entries.filter((entry) => each.every((found) => found.has(entry)))
      }
      // The one with that very number comes before whatever else has it in it somewhere.
      const exact = new Set(numbered(asked).map(({ id }) => id))
      hits = [...hits, ...entries.filter((entry) => entry.kind === 'document' && exact.has(entry.id) && !hits.includes(entry))]
      const within = (date: string | undefined): boolean =>
        first === undefined && last === undefined ? true : date !== undefined && (first === undefined || date >= first) && (last === undefined || date <= last)
      const rows = hits.flatMap((entry): { date?: string | undefined }[] => {
        if (entry.kind === 'document') {
          const document = data.documents.find(({ id }) => id === entry.id)
          return document === undefined || (document_type !== undefined && document.type !== document_type) || !within(document.issueDate) ? [] : [documentRow(document)]
        }
        if (entry.kind === 'request') {
          const request = together(data).find(({ id }) => id === entry.id)
          if (request === undefined || !within(localDay(request.receivedAt))) return []
          const who = names.get(request.customerId ?? '') ?? request.buyerName
          const hit = asked === '' ? null : matchRequest(request, asked, who)
          return [
            {
              request_id: request.id,
              number: titleOf(request),
              ...linksOf(request),
              date: localDay(request.receivedAt),
              from: who,
              their_reference: request.buyerReference,
              ...(isOrder(request) ? {} : { quoted: request.quotationId !== undefined }),
              ...(hit === null ? {} : { found: `${hit.excerpt.before}${hit.excerpt.match}${hit.excerpt.after}` }),
            } as never,
          ]
        }
        // Neither is of any day.
        if (first !== undefined || last !== undefined) return []
        if (entry.kind === 'customer') {
          const customer = data.customers.find(({ id }) => id === entry.id)
          return [{ customer_id: entry.id, customer: entry.label, phone: customer?.phone, email: customer?.email } as never]
        }
        return [{ item: entry.label } as never]
      })
      const byNumber = (row: object): number => ('document_id' in row && exact.has(String(row.document_id)) ? 0 : 1)
      // An order is called by the buyer's number, which says nothing of when it came. Ours does.
      const ours = new Map(together(data).map(({ id, number }) => [id, number]))
      const came = new Map(together(data).map((each) => [each.id, cameAt(each)]))
      const dateOf = (row: { date?: string | undefined }): string => ('request_id' in row ? came.get(String(row.request_id)) : undefined) ?? row.date ?? ''
      const numberOf = (row: object): string => ('request_id' in row ? (ours.get(String(row.request_id)) ?? '') : 'number' in row ? String(row.number) : '')
      // Newest first, and of one day's the last number given.
      rows.sort((a, b) => byNumber(a) - byNumber(b) || dateOf(b).localeCompare(dateOf(a)) || numberOf(b).localeCompare(numberOf(a), undefined, { numeric: true }))
      return { found: rows.length, ...(rows.length > MOST ? { shown: MOST } : {}), rows: rows.slice(0, MOST) }
    },

    read_document: ({ document_id }: { document_id: string }) => {
      const file = bench.files.get(document_id)
      if (file !== undefined) return { file: file.name, words: file.text === '' ? 'nothing could be read in it' : file.text }
      const card = bench.saved.has(document_id) ? undefined : bench.cards.get(document_id)
      if (card?.kind === 'document') return cardRow(card)
      return readDocument(bench.saved.get(document_id) ?? document_id)
    },

    read_request: ({ request_id }: { request_id: string }) => {
      const data = bench.now()
      const { customers } = data
      const request = find(together(data), request_id, 'request')
      if (isOrder(request)) ordersRead.push(request.id)
      const offered = offeredOn(request)
      // The names off a picture are surer than the words this device made out on it.
      const words = request.pages.filter((page) => page.details?.state !== 'offered').map(reliedOn).join('\n\n')
      const details = [request.buyerName, request.buyerReference, request.deliveryLocation, offered?.buyerName, offered?.buyerReference, offered?.deliveryLocation]
      const lineRow = (line: RequestLine) => ({
        ...numbersOf(line),
        description: line.description,
        quantity: line.quantityMilli === 0 ? 'not given' : line.quantityMilli / QUANTITY_SCALE,
        unit: line.unit,
      })
      for (const text of [words, ...request.pages.map(({ money }) => money), ...details]) if (text !== undefined) bench.said.add(text)
      for (const line of [...request.lineItems, ...(offered?.lineItems ?? [])]) bench.said.add(`${line.itemNumber ?? ''} ${line.description} ${line.quantityMilli / QUANTITY_SCALE}`)
      return {
        request_id: request.id,
        number: titleOf(request),
        ...linksOf(request),
        received: localDay(request.receivedAt),
        deadline: request.deadlineAt,
        from: request.buyerName,
        customer_id: request.customerId,
        customer: customerNames(customers).get(request.customerId ?? ''),
        their_reference: request.buyerReference,
        deliver_to: request.deliveryLocation,
        lines: request.lineItems.map(lineRow),
        ...(offered === null
          ? {}
          : {
              read_off_the_picture: {
                from: offered.buyerName,
                their_reference: offered.buyerReference,
                deadline: offered.deadlineAt ?? offered.deadlineSaid,
                deliver_to: offered.deliveryLocation,
                lines: offered.lineItems.map(lineRow),
              },
            }),
        ...(isOrder(request) ? {} : { quotation_id: request.quotationId }),
        ...(request.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting') ? { still_being_read: true } : {}),
        ...(request.pages.some((page) => page.unsure || page.reading === 'poor') ? { some_words_doubtful: true } : {}),
        words,
        ...(request.pages.some(({ money }) => money !== undefined) ? { prices_and_sums: request.pages.flatMap(({ money }) => money ?? []).join('\n') } : {}),
        ...(isOrder(request) ? { about_its_invoice: 'make its bill with create_document and this request_id, with its lines and prices: the app puts on its VAT, withholding tax, discount, delivery charge, number and address itself.' } : {}),
      }
    },

    get_customer: ({ customer_id }: { customer_id: string }) => {
      const { customers, documents } = bench.now()
      const customer = find(customers, customer_id, 'customer')
      const theirs = documents.filter((document) => document.customerId === customer.id).sort((a, b) => (b.issueDate ?? '').localeCompare(a.issueDate ?? ''))
      return {
        customer_id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.address,
        balances: balancesOf(customer.id).map((row) => ({ billed: formatMoney(row.billed), paid: formatMoney(row.paid), owes: formatMoney(row.owing) })),
        documents: theirs.slice(0, MOST).map(documentRow),
        ...(theirs.length > MOST ? { documents_in_all: theirs.length } : {}),
      }
    },

    get_deliveries: ({ customer_id }: { customer_id?: string }) => {
      const { documents, customers } = bench.now()
      if (customer_id !== undefined) find(customers, customer_id, 'customer')
      // The same answer Home and the list give.
      const orders = customer_id === undefined ? awaitingDelivery(documents) : ordersOf(documents).filter(({ order }) => order.customerId === customer_id)
      const rows = [...orders].sort((a, b) => (a.order.issueDate ?? '').localeCompare(b.order.issueDate ?? ''))
      return {
        orders_with_goods_still_owed: orders.filter((goods) => goods.outstandingMilli > 0).length,
        ...(rows.length > MOST ? { shown: MOST } : {}),
        orders: rows.slice(0, MOST).map(({ order, lines, state, deliveries }) => {
          // No prices: this is about goods.
          const { document_id, type, number, date, customer } = documentRow(order)
          return {
            document_id, type, number, date, customer,
            state: state.replace('_', ' '),
            lines: lines.map((line) => ({
              description: line.description,
              ordered: line.orderedMilli / QUANTITY_SCALE,
              delivered: line.deliveredMilli / QUANTITY_SCALE,
              still_to_go: line.outstandingMilli / QUANTITY_SCALE,
              why_not_yet: order.deliveryNotes?.[line.id],
            })),
            deliveries: deliveries.map((trip) => ({ document_id: trip.id, number: referenceOf(trip), date: trip.issueDate, signed_for: isConfirmed(trip) })),
          }
        }),
      }
    },

    get_jobs: () => {
      const { orders, requests, documents, customers } = bench.now()
      const jobs = jobsOf(orders, requests, documents).jobs ?? []
      const names = customerNames(customers)
      const row = (record: RequestRecord, of?: RequestRecord) => ({
        request_id: record.id,
        number: titleOf(record),
        customer: names.get(record.customerId ?? of?.customerId ?? '') ?? (record.buyerName || of?.buyerName),
        came: localDay(record.receivedAt),
        deadline: record.deadlineAt,
      })
      // Counted here and in two lists: added up from one list, one order was told to somebody as three (30 Dec 2026).
      const list = (rows: readonly object[]) => ({ how_many: rows.length, ...(rows.length > MOST ? { shown: MOST } : {}), each: rows.slice(0, MOST) })
      return {
        purchase_orders_to_finish: list(
          jobs.flatMap((job) =>
            job.kind === 'answer'
              ? []
              : [{ ...row(job.work.order, job.work.of), wants: (['invoice', 'waybill'] as const).filter((kind) => job.work[kind].step !== 'done').map((kind) => saidOf(kind, job.work, bench.strings, profile)) }],
          ),
        ),
        requests_to_quote: list(jobs.flatMap((job) => (job.kind === 'answer' ? [row(job.request)] : []))),
      }
    },

    get_money: ({ from, to }: { from?: string; to?: string }) => {
      const { documents, payments, creditNotes, customers, expenses, missing } = bench.now()
      const first = day(from) ?? monthStart(bench.today())
      const last = day(to) ?? bench.today()
      const superseded = new Set(billedInvoices(documents).flatMap((invoice) => (invoice.balanceSuperseded === true ? [invoice.id] : [])))
      const owed = documents
        .filter((document) => !superseded.has(document.id))
        .flatMap((document) => {
          const left = owedOn(document)
          return left === null || !isPositive(left) ? [] : [{ document, left }]
        })
        .sort((a, b) => b.left.minor - a.left.minor)
      const late = owed.filter(({ document }) => document.dueDate !== undefined && document.dueDate < bench.today())
      const overdue = new Map<string, Money>()
      for (const { left } of late) overdue.set(left.currency, overdue.has(left.currency) ? add(overdue.get(left.currency) as Money, left) : left)
      const received = receivedByCurrency(
        payments.map((payment) => ({ ...payment, paidAt: localDay(payment.paidAt) })),
        first,
        addDays(last, 1),
      )
      return {
        outstanding: [...outstandingByCurrency(statDocuments(documents), payments, creditNotes).values()].map((each) => formatMoney(each)),
        overdue: { documents: late.length, amounts: [...overdue.values()].map((each) => formatMoney(each)) },
        by_customer: customers
          .map((customer) => ({ customer, owing: balancesOf(customer.id).filter((row) => isPositive(row.owing)) }))
          .filter(({ owing }) => owing.length > 0)
          .sort((a, b) => (b.owing[0]?.owing.minor ?? 0) - (a.owing[0]?.owing.minor ?? 0))
          .slice(0, MOST)
          .map(({ customer, owing }) => ({ customer_id: customer.id, customer: customer.name, owes: owing.map((row) => formatMoney(row.owing)) })),
        by_document: owed.slice(0, MOST).map(({ document, left }) => ({ ...documentRow(document), due: document.dueDate, still_owed: formatMoney(left) })),
        ...(owed.length > MOST ? { documents_in_all: owed.length } : {}),
        received: { from: first, to: last, amounts: [...received.values()].map((each) => formatMoney(each)) },
        // Nothing is said of what was spent where the list of it could not be read.
        ...(missing.includes('expenses')
          ? {}
          : { spent_and_kept: [...inOutKept(payments, expenses, { from: first, to: addDays(last, 1) }).values()].map(({ moneyOut, kept }) => ({ spent: formatMoney(moneyOut), kept: formatMoney(kept) })) }),
      }
    },

    list_saved_items: ({ query = '' }: { query?: string }) => {
      const { tight } = fold(query)
      const items = bench.now().items.filter((item) => fold(item.name).tight.includes(tight))
      for (const item of items) known.add(item.name)
      return {
        found: items.length,
        items: [...items]
          .sort((a, b) => b.timesUsed - a.timesUsed)
          .slice(0, MOST)
          .map((item) => ({ item: item.name, unit: item.unit, last_price: item.lastPrice === undefined ? undefined : formatMoney(item.lastPrice) })),
      }
    },

    find_past_prices: ({ parts }: { parts: Part[] }) =>
      parts.map((part) => {
        const prices = pastPrices(bench.now(), currency(), part, referenceOf).slice(0, MOST_PRICES)
        for (const price of prices) known.add(price.description)
        return { ...part, prices: prices.length === 0 ? 'never priced before' : prices.map(priceRow) }
      }),
  }
}
