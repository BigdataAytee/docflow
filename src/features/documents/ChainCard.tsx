/**
 * Every paper of one piece of business, from any of them: what it came from
 * above it, what came out of it below, each one tap away.
 */
import { type ReactNode, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

import { useCompany } from '../../app/context'
import { displayStatus } from '../../app/derive'
import { documentPath, requestPath } from '../../app/paths'
import { useAppData } from '../../app/store'
import { useOrderLinks } from '../../app/useOrderLinks'
import { paymentsKnown } from '../../app/Unavailable'
import type { DocumentRecord, Payment } from '../../data/repositories'
import { localDay } from '../../domain/dates/calendar'
import { isConfirmed, isDelivery } from '../../domain/deliveries/ledger'
import { chainOf } from '../../domain/documents/chain'
import type { DocumentType } from '../../domain/documents/types'
import { format } from '../../domain/locale/data/strings'
import { label as typeLabel } from '../../domain/locale/profile'
import type { RequestRecord } from '../../domain/requests/types'
import { Icon, type IconName, TYPE_PALETTE } from '../../ui'
import { formatMoney } from '../customers/formatMoney'
import { receiptForPayment } from '../payments/receiptFlow'
import { isOrder } from '../../domain/requests/order'
import { joined } from '../../domain/requests/orderWork'
import { titleOf } from '../../domain/requests/title'

interface Row {
  readonly id: string
  readonly icon: IconName
  readonly ink: string
  readonly name: string
  readonly detail: string
  /** Where a tap goes. Null on the one being looked at. */
  readonly to: string | null
}

const PAPERS: readonly DocumentType[] = ['invoice', 'waybill']

export function ChainCard({ of }: { readonly of: DocumentRecord | RequestRecord }) {
  const { profile, showDate, strings } = useCompany()
  const data = useAppData()
  const { documents, requests, orders, payments, creditNotes, customers } = data
  const links = useOrderLinks()
  const words = strings.chain
  const today = localDay(new Date().toISOString())
  const isPaper = 'type' in of

  const paper = (one: DocumentRecord): Row => {
    const status = displayStatus(one, paymentsKnown(data), today, creditNotes, documents)
    return {
      id: one.id,
      icon: TYPE_PALETTE[one.type].icon,
      ink: TYPE_PALETTE[one.type].ink,
      name: `${typeLabel(profile, one.type)} ${one.issuedReference ?? `(${strings.savedDocument.notIssuedYet})`}`,
      detail: [
        isDelivery(one) ? (isConfirmed(one) ? words.signedFor : words.notSigned) : (strings.statuses[status] ?? status),
        one.issueDate === undefined ? '' : showDate(one.issueDate),
      ].filter((part) => part !== '').join(' · '),
      to: one.id === of.id ? null : documentPath(one.id),
    }
  }
  const enquiry = (one: RequestRecord): Row => ({
    id: one.id,
    icon: 'clipboard',
    ink: 'rgb(var(--brand-ink))',
    name: isOrder(one) ? titleOf(one) : format(words.request, { number: titleOf(one) }),
    detail: [one.buyerName ?? '', showDate(one.receivedAt)].filter((part) => part !== '').join(' · '),
    to: one.id === of.id ? null : requestPath(one.id),
  })
  const money = (one: Payment): Row => {
    const paperOf = receiptForPayment(documents, one.id)?.id ?? one.allocations[0]?.invoiceId
    return {
      id: one.id,
      icon: 'cash',
      ink: TYPE_PALETTE.receipt.ink,
      name: format(words.payment, { amount: formatMoney(one.amount) }),
      detail: showDate(localDay(one.paidAt)),
      to: paperOf === undefined || paperOf === of.id ? null : documentPath(paperOf),
    }
  }

  const chain = useMemo(() => chainOf(of.id, { documents, requests: [...requests, ...joined(orders, documents, links)], payments }), [of.id, documents, requests, orders, links, payments])
  const papers = isPaper ? [...chain.documents, of] : chain.documents
  // In the order business is done, whichever of them this is.
  const inOrder = (type: DocumentType) => documents.filter((one) => one.type === type && papers.some((paper) => paper.id === one.id)).map(paper)
  const enquiries = isPaper ? chain.requests : [of, ...chain.requests]
  const rows: Row[] = [
    ...enquiries.filter((one) => !isOrder(one)).map(enquiry),
    ...inOrder('quotation'),
    // The customer's yes comes after the offer and before the bill.
    ...enquiries.filter(isOrder).map(enquiry),
    ...PAPERS.flatMap(inOrder),
    ...chain.payments.map(money),
    ...inOrder('receipt'),
  ]

  const others =
    isPaper && of.type === 'waybill' && of.customerId !== undefined
      ? documents.filter((one) => isDelivery(one) && one.customerId === of.customerId && one.id !== of.id && !chain.documents.some((paper) => paper.id === one.id))
      : []

  return (
    <>
      {rows.length > 1 && (
        <Card title={words.title}>
          {rows.map((row) => (
            <Line key={row.id} row={row} here={row.id === of.id ? words.thisOne : undefined} />
          ))}
        </Card>
      )}
      {others.length > 0 && (
        <Card title={format(words.otherDeliveries, { name: customers.find((row) => row.id === (of as DocumentRecord).customerId)?.name ?? '' })}>
          {others.map((one) => (
            <Line key={one.id} row={paper(one)} />
          ))}
        </Card>
      )}
    </>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="glass rounded-2xl p-4" aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-2 space-y-1">{children}</ul>
    </section>
  )
}

function Line({ row, here }: { row: Row; here?: string | undefined }) {
  const navigate = useNavigate()
  const { to } = row
  const body = (
    <>
      <span aria-hidden="true" className="shrink-0" style={{ color: row.ink }}>
        <Icon name={row.icon} size={1.1} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[13px] font-semibold">{row.name}</span>
        <span className="block break-words text-[11px] opacity-70">{row.detail}</span>
      </span>
    </>
  )
  return (
    <li>
      {to === null ? (
        <div className={`flex min-h-tap items-center gap-3 rounded-xl px-3 py-1.5 ${here === undefined ? '' : 'bg-ink/[0.05]'}`} {...(here === undefined ? {} : { 'aria-current': 'true' as const })}>
          {body}
          {here !== undefined && <span className="shrink-0 text-[11px] opacity-70">{here}</span>}
        </div>
      ) : (
        <button type="button" onClick={() => navigate(to)} aria-label={row.name} className="tap-scale flex min-h-tap w-full items-center gap-3 rounded-xl px-3 py-1.5 text-start">
          {body}
          <span aria-hidden="true" className="shrink-0 opacity-50">
            ›
          </span>
        </button>
      )}
    </li>
  )
}
