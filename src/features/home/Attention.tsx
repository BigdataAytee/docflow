/** What needs somebody, a line for each, and nothing at all where there is none (owner, 1 Jan 2027). */
import { useCompany } from '../../app/context'
import type { Standing, Waiting } from '../../app/standing'
import { daysBetween } from '../../domain/dates/calendar'
import { format } from '../../domain/locale/data/strings'
import { pluralLabel } from '../../domain/locale/profile'
import { Icon, type IconName } from '../../ui'
import { type Place, countOf } from './summary'

interface Line {
  readonly to: Place
  readonly icon: IconName
  readonly label: string
  readonly count: number
  readonly age: string
  readonly isUrgent?: boolean
}

export function Attention({ standing, today, onOpen }: { readonly standing: Standing; readonly today: string; readonly onOpen: (to: Place) => void }) {
  const { profile, strings } = useCompany()
  const words = strings.home.attention
  const waited = (waiting: Waiting | null, [now, one, many]: readonly [string, string, string]): string => {
    if (waiting?.since === undefined) return ''
    const days = daysBetween(waiting.since, today)
    return days < 1 ? now : days === 1 ? one : format(many, { n: String(days) })
  }
  const dueNow = countOf(standing.dueToday)
  const due = dueNow + countOf(standing.dueTomorrow)
  const lines: readonly Line[] = [
    { to: 'due', icon: 'alert-triangle', label: words.due, count: due, age: dueNow === 0 ? words.tomorrow : dueNow === due ? words.today : format(words.todayOf, { n: String(dueNow) }), isUrgent: true },
    { to: 'unquoted', icon: 'list', label: words.unquoted, count: countOf(standing.unquoted), age: waited(standing.unquoted, words.oldest) },
    { to: 'toBill', icon: 'file-invoice', label: format(words.toBill, { bills: pluralLabel(profile, 'invoice') }), count: countOf(standing.toBill), age: waited(standing.toBill, words.oldest) },
    { to: 'unanswered', icon: 'send', label: words.unanswered, count: countOf(standing.unanswered), age: waited(standing.unanswered, words.oldest) },
    { to: 'toDeliver', icon: 'truck-delivery', label: words.toDeliver, count: countOf(standing.toDeliver), age: waited(standing.toDeliver, words.oldest) },
    { to: 'overdue', icon: 'alert-triangle', label: words.overdue, count: countOf(standing.overdue), age: waited(standing.overdue, words.lateBy) },
  ]
  const shown = lines.filter(({ count }) => count > 0)
  if (shown.length === 0) return null
  return (
    <section className="pt-3" aria-label={strings.home.needsAttention}>
      <ul className="glass overflow-hidden rounded-[18px]">
        {shown.map(({ to, icon, label, count, age, isUrgent = false }) => (
          <li key={to} className="border-b border-edge/5 last:border-0">
            <button
              type="button"
              data-attention={to}
              onClick={() => onOpen(to)}
              className={`flex min-h-tap w-full items-center gap-2.5 px-3 py-1.5 text-start text-[13px] ${isUrgent ? 'bg-status-warn-tint font-semibold text-status-warn' : ''}`}
            >
              <Icon name={icon} size={0.95} className="shrink-0 opacity-80" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {label} <span className="font-semibold tabular-nums">{count}</span>
              </span>
              <span className={`shrink-0 text-[11.5px] tabular-nums ${isUrgent ? '' : 'opacity-75'}`}>{age}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
