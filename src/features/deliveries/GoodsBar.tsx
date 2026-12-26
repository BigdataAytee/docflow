/**
 * How far an order has got, in one line, and the next waybill in one tap.
 *
 * The state is worked out from the waybills. There is nothing here to switch.
 */
import { useCompany } from '../../app/context'
import { type Goods, hasNothingToGo } from '../../domain/deliveries/ledger'
import { format } from '../../domain/locale/data/strings'
import { labelInSentence } from '../../domain/locale/profile'
import { Icon } from '../../ui'
import { count } from './count'

export function GoodsBar({ goods, started, onDeliver, onNothing }: { readonly goods: Goods; readonly started: boolean; readonly onDeliver?: () => void; readonly onNothing?: (nothing: boolean) => void }) {
  const { profile, strings } = useCompany()
  const words = strings.deliveries
  const label = labelInSentence(profile, 'waybill')
  if (hasNothingToGo(goods)) {
    return (
      <section className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{words.noGoods}</p>
          <p className="mt-0.5 text-xs opacity-80">{words.noGoodsWhy}</p>
        </div>
        {onNothing !== undefined && (
          <button type="button" onClick={() => onNothing(false)} className="min-h-tap px-2 text-xs font-semibold text-brand-ink underline">
            {words.noGoodsUndo}
          </button>
        )}
      </section>
    )
  }
  return (
    <section className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3" data-goods={goods.state}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{words.states[goods.state]}</p>
        <p className="mt-0.5 text-xs opacity-80">
          {format(words.progress, { done: count(goods.deliveredMilli), all: count(goods.orderedMilli), left: count(goods.outstandingMilli) })}
        </p>
      </div>
      {goods.outstandingMilli > 0 && onDeliver !== undefined && (
        <button type="button" onClick={onDeliver} className="glass-pill tap-scale flex min-h-tap items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-brand-ink">
          <Icon name="truck-delivery" size={1} />
          {format(started ? words.finish : words.make, { label })}
        </button>
      )}
      {onNothing !== undefined && !started && goods.order.type === 'invoice' && goods.deliveries.length === 0 && (
        <button type="button" onClick={() => onNothing(true)} className="-my-1 min-h-tap w-full text-start text-xs font-semibold text-brand-ink underline">
          {words.noGoods}
        </button>
      )}
    </section>
  )
}
