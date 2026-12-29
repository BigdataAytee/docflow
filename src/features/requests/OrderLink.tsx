/**
 * AN ORDER AND ITS REQUEST, each naming the other (owner, 29 Dec 2026).
 *
 * Found by itself, it only says which. Where there are two it could be, they
 * are shown to be tapped; where there is none, one can be picked, and it goes
 * on looking as requests come in.
 */
import { useDeferredValue, useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import type { Match } from '../../domain/requests/orderMatch'
import { titleOf } from '../../domain/requests/title'
import type { RequestRecord } from '../../domain/requests/types'
import { Sheet } from '../../ui/Sheet'
import { matchRequest } from './match'

const ROW = 'raised tap-scale min-h-tap w-full rounded-xl bg-surface p-3 text-start text-sm'
/** As many as fit without scrolling for ever: the box above narrows them. */
const MOST = 30

export interface OrderLinkProps {
  /** Undefined while the order is still being read. */
  readonly match: Match | undefined
  readonly requests: readonly RequestRecord[]
  readonly nameOf: (customerId: string | undefined) => string | undefined
  readonly onOpen: (request: RequestRecord) => void
  /** The one it is for, or '' for none of them. */
  readonly onSay: (requestId: string) => void
}

export function OrderLink({ match, requests, nameOf, onOpen, onSay }: OrderLinkProps) {
  const { showDate, strings } = useCompany()
  const s = strings.requests
  const [choosing, setChoosing] = useState(false)
  const row = (request: RequestRecord, tap: () => void) => (
    <li key={request.id}>
      <button type="button" onClick={tap} className={ROW}>
        <span className="block font-semibold [overflow-wrap:anywhere]">{titleOf(request)}</span>
        <span className="block text-xs opacity-70 [overflow-wrap:anywhere]">
          {[nameOf(request.customerId) || request.buyerName || s.buyerUnknown, showDate(request.receivedAt)].join(' · ')}
        </span>
      </button>
    </li>
  )
  const say = (id: string): void => {
    setChoosing(false)
    onSay(id)
  }
  if (match === undefined) return <p role="status" className="mt-3 text-sm opacity-70">{s.orderMatching}</p>
  const one = requests.find(({ id }) => id === match.of)
  const likely = match.likely.flatMap((id) => requests.filter((request) => request.id === id))
  return (
    <section aria-label={s.orderWhich} className="mt-3">
      {one !== undefined ? (
        <>
          <button type="button" onClick={() => onOpen(one)} className={ROW}>
            <span className="block font-semibold [overflow-wrap:anywhere]">{format(s.orderFor, { number: titleOf(one) })}</span>
            <span className="block text-xs opacity-70">{s.orderForOpen}</span>
          </button>
          <button type="button" onClick={() => setChoosing(true)} className="mt-1 min-h-tap rounded-full px-3 text-xs font-semibold">
            {s.orderChange}
          </button>
        </>
      ) : (
        <div className="glass rounded-2xl p-3">
          <p className="text-sm font-semibold">{likely.length > 0 ? s.orderWhich : s.orderNoRequest}</p>
          {likely.length > 0 ? (
            <ul className="mt-2 space-y-2">{likely.map((request) => row(request, () => say(request.id)))}</ul>
          ) : (
            !match.said && <p className="mt-1 text-xs opacity-70">{s.orderNoRequestBody}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {requests.length > 0 && (
              <button type="button" onClick={() => setChoosing(true)} className="raised tap-scale min-h-tap rounded-full bg-surface px-4 text-sm font-semibold">
                {s.orderChoose}
              </button>
            )}
            {likely.length > 0 && (
              <button type="button" onClick={() => say('')} className="min-h-tap rounded-full px-4 text-sm font-semibold">
                {s.orderNoneOfThese}
              </button>
            )}
          </div>
        </div>
      )}
      {choosing && (
        <Choose requests={requests} nameOf={nameOf} row={(request) => row(request, () => say(request.id))} onNone={() => say('')} onClose={() => setChoosing(false)} />
      )}
    </section>
  )
}

function Choose({ requests, nameOf, row, onNone, onClose }: Pick<OrderLinkProps, 'requests' | 'nameOf'> & { readonly row: (request: RequestRecord) => React.ReactNode; readonly onNone: () => void; readonly onClose: () => void }) {
  const { strings } = useCompany()
  const s = strings.requests
  const [query, setQuery] = useState('')
  const typed = useDeferredValue(query).trim()
  const found = useMemo(
    () =>
      requests
        .filter((request) => typed === '' || matchRequest(request, typed, nameOf(request.customerId)) !== null)
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.number.localeCompare(a.number))
        .slice(0, MOST),
    [requests, typed, nameOf],
  )
  return (
    <Sheet label={s.orderWhich} onDismiss={onClose}>
      <h2 className="text-sm font-semibold">{s.orderWhich}</h2>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={s.orderFindRequest} aria-label={s.orderFindRequest} className="recessed mt-3 min-h-tap w-full rounded-lg px-4 text-sm" />
      <ul className="mt-3 space-y-2">{found.map(row)}</ul>
      {found.length === 0 && <p className="text-sm opacity-70">{s.noMatch}</p>}
      <button type="button" onClick={onNone} className="mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold">
        {s.orderNoneOfThese}
      </button>
      <button type="button" onClick={onClose} className="mt-1 min-h-tap w-full rounded-full px-4 text-sm font-semibold">
        {strings.common.cancel}
      </button>
    </Sheet>
  )
}

/** On a request: every order that has come for it. */
export function OrdersOf({ orders, onOpen }: { readonly orders: readonly RequestRecord[]; readonly onOpen: (order: RequestRecord) => void }) {
  const { showDate, strings } = useCompany()
  return (
    <>
      {orders.map((order) => (
        <button key={order.id} type="button" onClick={() => onOpen(order)} className={`${ROW} mt-3`}>
          <span className="block font-semibold [overflow-wrap:anywhere]">{format(strings.requests.orderReceivedNamed, { number: titleOf(order) })}</span>
          <span className="block text-xs opacity-70">
            {showDate(order.receivedAt)} · {strings.requests.orderOpen}
          </span>
        </button>
      ))}
    </>
  )
}
