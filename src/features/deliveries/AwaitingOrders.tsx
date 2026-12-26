/**
 * Orders with goods still owed: what, why not yet, and the waybill for it.
 *
 * The list on its own screen and the one on a customer's page are this, so they
 * cannot count differently.
 */
import { useState } from 'react'

import { useCompany } from '../../app/context'
import type { DocumentRecord } from '../../data/repositories'
import type { Goods, GoodsLine } from '../../domain/deliveries/ledger'
import { format } from '../../domain/locale/data/strings'
import { label as typeLabel, labelInSentence } from '../../domain/locale/profile'
import { Icon } from '../../ui'
import { count } from './count'

export interface AwaitingOrdersProps {
  readonly orders: readonly Goods<DocumentRecord>[]
  /** Whose each one is. Left out on that customer's own page. */
  readonly customerOf?: (order: DocumentRecord) => string | undefined
  /** Whether its next waybill is already started. */
  readonly isStarted: (order: DocumentRecord) => boolean
  readonly onOpen: (order: DocumentRecord) => void
  readonly onDeliver: (order: DocumentRecord) => void
  readonly onNothing: (order: DocumentRecord) => void
  readonly onNote: (order: DocumentRecord, lineId: string, note: string) => void
}

/** Oldest first: the one waiting longest is the one to do. */
export const oldestFirst = (orders: readonly Goods<DocumentRecord>[]): Goods<DocumentRecord>[] =>
  [...orders].sort((a, b) => (a.order.issueDate ?? '').localeCompare(b.order.issueDate ?? '') || a.order.id.localeCompare(b.order.id))

export function AwaitingOrders({ orders, customerOf, isStarted, onOpen, onDeliver, onNothing, onNote }: AwaitingOrdersProps) {
  const { profile, showDate, strings } = useCompany()
  const words = strings.deliveries
  const waybill = labelInSentence(profile, 'waybill')
  return (
    <ul className="space-y-2.5">
      {oldestFirst(orders).map(({ order, lines, state, deliveries }) => {
        const reference = `${typeLabel(profile, order.type)} ${order.issuedReference ?? ''}`
        const who = customerOf?.(order)
        return (
          <li key={order.id} className="glass rounded-2xl p-3.5">
            <button type="button" onClick={() => onOpen(order)} aria-label={reference} className="flex min-h-tap w-full items-center gap-3 text-start">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold">{who ?? reference}</span>
                <span className="block break-words text-[11px] opacity-70">
                  {[who === undefined ? '' : reference, order.issueDate === undefined ? '' : format(words.since, { date: showDate(order.issueDate) }), words.states[state]]
                    .filter((part) => part !== '')
                    .join(' · ')}
                </span>
              </span>
              <span aria-hidden="true" className="shrink-0 opacity-50">
                ›
              </span>
            </button>
            <ul className="mt-1.5 space-y-1">
              {lines
                .filter((line) => line.outstandingMilli > 0)
                .map((line) => (
                  <Owed key={line.id} line={line} note={order.deliveryNotes?.[line.id] ?? ''} onNote={(note) => onNote(order, line.id, note)} />
                ))}
            </ul>
            <button
              type="button"
              onClick={() => onDeliver(order)}
              className="glass-pill tap-scale mt-3 flex min-h-tap w-full items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold text-brand-ink"
            >
              <Icon name="truck-delivery" size={1} />
              {format(isStarted(order) ? words.finish : words.make, { label: waybill })}
            </button>
            {order.type === 'invoice' && deliveries.length === 0 && !isStarted(order) && (
              <button type="button" onClick={() => onNothing(order)} aria-label={`${words.noGoods}: ${reference}`} className="min-h-tap w-full text-xs font-semibold text-brand-ink underline">
                {words.noGoods}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Owed({ line, note, onNote }: { line: GoodsLine; note: string; onNote: (note: string) => void }) {
  const { strings } = useCompany()
  const words = strings.deliveries
  const [writing, setWriting] = useState<string | null>(null)
  const done = () => {
    if (writing !== null && writing.trim() !== note) onNote(writing.trim())
    setWriting(null)
  }
  return (
    <li className="flex items-center gap-2">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[12.5px]">{format(words.item, { count: count(line.outstandingMilli), name: line.description })}</span>
        {writing !== null ? (
          <input
            autoFocus
            value={writing}
            aria-label={format(words.noteFor, { name: line.description })}
            placeholder={words.notePlaceholder}
            onChange={(event) => setWriting(event.target.value)}
            onBlur={done}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            className="sunken mt-1 min-h-tap w-full rounded-[10px] px-2.5 text-xs"
          />
        ) : (
          note !== '' && <span className="block break-words text-[11px] italic opacity-80">{note}</span>
        )}
      </span>
      {writing === null && (
        <button
          type="button"
          onClick={() => setWriting(note)}
          aria-label={format(note === '' ? words.addNote : words.changeNote, { name: line.description })}
          className="tap-scale grid min-h-tap min-w-tap shrink-0 place-items-center rounded-lg text-brand-ink"
        >
          <Icon name="pencil" size={0.9} />
        </button>
      )}
    </li>
  )
}
