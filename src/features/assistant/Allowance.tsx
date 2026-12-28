/**
 * What is left of the day's free allowance. Cloudflare counts it from midnight
 * to midnight in Greenwich, so when it is back is said in the time here.
 */
import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'

/** Neurons for one enquiry quoted from start to finish, as measured: `docs/deploy/assistant.md`. */
export const A_QUOTATION = 300

/** When it starts again: the next midnight in Greenwich, by the clock here. */
export function backAt(now: Date): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  return next.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function Allowance({ spent, limit }: { readonly spent: number; readonly limit: number }) {
  const { strings } = useCompany()
  const s = strings.assistant
  const left = Math.max(0, limit - spent)
  const count = Math.floor(left / A_QUOTATION)
  const words = left === 0 ? s.leftNone : count > 1 ? s.left : count === 1 ? s.leftOne : s.leftLittle
  return (
    <div>
      <p className="text-xs font-medium tabular-nums">{format(words, { left: left.toLocaleString(), limit: limit.toLocaleString(), count, time: backAt(new Date()) })}</p>
      <div aria-hidden className="recessed mt-1 h-1.5 overflow-hidden rounded-full">
        <div className={`h-full rounded-full ${left <= limit / 10 ? 'bg-status-warn' : 'bg-brand'}`} style={{ width: `${limit === 0 ? 0 : (left / limit) * 100}%` }} />
      </div>
    </div>
  )
}
