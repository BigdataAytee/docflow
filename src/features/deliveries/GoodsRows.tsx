/**
 * What is going out on this trip, each quantity changed where it stands.
 *
 * A waybill opens holding everything still owed. Lower a number, or take a line
 * off, and that is the whole of it. What has been taken off waits underneath
 * with the way back on.
 */
import { type ReactNode, useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import type { GoingOut, GoodsLine } from '../../domain/deliveries/ledger'
import type { LineItem } from '../../domain/documents/types'
import { format } from '../../domain/locale/data/strings'
import { parseAmount } from '../../domain/money/parse'
import { Icon } from '../../ui'
import { count } from './count'

/** How this waybill stands against the order it answers. */
export interface AgainstOrder {
  readonly reference: string
  readonly going: ReadonlyMap<string, GoingOut>
  /** Still owed and not on this one. */
  readonly left: readonly GoodsLine[]
}

export function GoodsRows({
  lines,
  against,
  onChange,
  onEdit,
  photo,
  editing,
}: {
  readonly lines: readonly LineItem[]
  readonly against?: AgainstOrder
  readonly onChange: (lines: readonly LineItem[]) => void
  /** Puts a line back in the boxes above, to change its words. */
  readonly onEdit: (line: LineItem) => void
  readonly photo: (line: LineItem) => ReactNode
  readonly editing: string | null
}) {
  const { strings } = useCompany()
  const words = strings.deliveries
  const elsewhere = (against?.left ?? []).filter((one) => !lines.some((line) => line.id === one.id))
  return (
    <>
      <ul className="space-y-1.5">
        {lines.map((line, index) => {
          const going = against?.going.get(line.id)
          const wrong =
            going?.problem === 'too_many'
              ? format(words.tooMany, { left: count(going.leftMilli), all: count(going.orderedMilli), gone: count(going.goneMilli) })
              : going?.problem === 'not_ordered'
                ? format(words.notOrdered, { reference: against?.reference ?? '' })
                : null
          return (
            <li key={line.id} className="glass rounded-xl px-2.5 py-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(line)}
                  aria-label={format(strings.items.change, { name: line.description })}
                  aria-pressed={editing === line.id}
                  className="min-h-tap min-w-0 flex-1 text-start"
                >
                  <span className="block break-words text-[11.5px] font-semibold">{line.description}</span>
                  {going !== undefined && going.problem !== 'not_ordered' && (
                    <span className="mt-0.5 block text-[10px] opacity-70">
                      {format(words.stillOwed, { left: count(going.leftMilli), all: count(going.orderedMilli) })}
                    </span>
                  )}
                </button>
                <Quantity
                  label={format(words.quantityOf, { name: line.description })}
                  milli={line.quantityMilli}
                  wrong={wrong !== null}
                  onChange={(quantityMilli) => onChange(lines.map((row, at) => (at === index ? { ...row, quantityMilli } : row)))}
                />
                {photo(line)}
                <button
                  type="button"
                  onClick={() => onChange(lines.filter((_, at) => at !== index))}
                  aria-label={`${strings.common.remove}: ${line.description}`}
                  className="tap-scale grid min-h-tap min-w-tap shrink-0 place-items-center rounded-lg text-status-bad/70"
                >
                  <Icon name="trash" size={0.9} />
                </button>
              </div>
              {wrong !== null && (
                <p role="alert" className="mt-1 text-[11px] font-medium text-status-bad">
                  {wrong}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {elsewhere.length > 0 && (
        <section className="pt-1">
          <h3 className="px-1 text-[10.5px] font-semibold opacity-70">{words.notOnThis}</h3>
          <ul className="mt-1.5 space-y-1.5">
            {elsewhere.map((one) => (
              <li key={one.id} className="flex items-center gap-2 rounded-xl border border-dashed border-edge/20 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 break-words text-[11.5px]">
                  {one.description}
                  <span className="block text-[10px] opacity-70">
                    {format(words.stillOwed, { left: count(one.outstandingMilli), all: count(one.orderedMilli) })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onChange([...lines, { id: one.id, description: one.description, quantityMilli: one.outstandingMilli, taxable: true }])}
                  aria-label={format(words.putOn, { name: one.description })}
                  className="tap-scale grid min-h-tap min-w-tap shrink-0 place-items-center rounded-lg text-brand-ink"
                >
                  <Icon name="plus" size={1} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Quantity({ label, milli, wrong, onChange }: { label: string; milli: number; wrong: boolean; onChange: (milli: number) => void }) {
  const [typed, setTyped] = useState(count(milli))
  // Changed from outside: the line's words were edited, or it was put back on.
  useEffect(() => {
    setTyped((now) => (parseAmount(now, { scale: 1000 }) === milli ? now : count(milli)))
  }, [milli])
  return (
    <input
      inputMode="decimal"
      value={typed}
      aria-label={label}
      aria-invalid={wrong}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        setTyped(event.target.value)
        const amount = parseAmount(event.target.value, { scale: 1000 })
        if (amount !== null && amount > 0) onChange(amount)
      }}
      // Left empty, it is the number it was: taking a line off has its own button.
      onBlur={() => setTyped(count(milli))}
      className={`sunken min-h-tap w-16 shrink-0 rounded-[10px] px-2 text-center text-[13px] font-semibold tabular-nums ${wrong ? 'text-status-bad' : ''}`}
    />
  )
}
