/**
 * Settings → Bin. What was deleted in the last 30 days, who by, and one tap to
 * put it back exactly as it was. Read when it is opened: nothing else asks.
 */
import { useCallback, useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import { useAppData } from '../../app/store'
import { BIN_DAYS, type BinEntry } from '../../data/repositories'
import { localDay } from '../../domain/dates/calendar'
import { format } from '../../domain/locale/data/strings'
import { ConfirmSheet, EmptyState, SkeletonList } from '../../ui'
import { whatItWas } from './words'

const daysLeft = (deletedAt: string): number => Math.max(0, Math.ceil(BIN_DAYS - (Date.now() - Date.parse(deletedAt)) / 86_400_000))

export function BinPanel() {
  const { companyId, repositories, profile, showDate, strings } = useCompany()
  const { actions, isOwner, deleted } = useAppData()
  const [entries, setEntries] = useState<readonly BinEntry[] | 'lost' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const b = strings.bin

  const look = useCallback(() => repositories.bin.list(companyId).then(setEntries, () => setEntries((held) => held ?? 'lost')), [repositories, companyId])
  useEffect(() => void look(), [look, deleted])

  const putBack = (entry: BinEntry): void => {
    setProblem(null)
    setEntries((held) => (Array.isArray(held) ? held.filter(({ id }) => id !== entry.id) : held))
    actions.restore(entry).catch((cause: unknown) => {
      console.warn('Could not put it back:', cause)
      setProblem(b.putBackFailed)
    }).finally(() => void look())
  }

  return (
    <section className="space-y-4 px-4 py-4">
      <header>
        <h1 className="text-lg font-bold">{b.title}</h1>
        <p className="mt-0.5 text-xs leading-relaxed opacity-70">{b.explain}</p>
      </header>
      {problem !== null && <p role="alert" className="text-sm font-medium text-status-bad">{problem}</p>}
      {entries === null && <SkeletonList rows={3} label={strings.common.loading} />}
      {entries === 'lost' && <EmptyState title={format(strings.unavailable.title, { what: strings.bin.title })} body={b.notYet} />}
      {Array.isArray(entries) && entries.length === 0 && <EmptyState title={b.empty} body={b.emptyBody} />}
      {Array.isArray(entries) && entries.length > 0 && (
        <>
          {!isOwner && <p className="text-xs opacity-70">{b.staffNote}</p>}
          <ul className="glass-solid divide-y divide-ink/10 overflow-hidden rounded-2xl">
            {(entries as readonly BinEntry[]).map((entry) => {
              const date = showDate(localDay(entry.deletedAt))
              const left = daysLeft(entry.deletedAt)
              const what = whatItWas(strings, profile, entry)
              return (
                <li key={entry.id} className="flex items-center gap-3 p-3">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium">{what}</span>
                    <span className="block text-xs opacity-70">
                      {entry.by === undefined ? format(b.when, { date }) : format(b.by, { name: entry.by, date })} · {left <= 1 ? b.lastDay : format(b.left, { count: left })}
                    </span>
                  </span>
                  {isOwner && (
                    <button type="button" onClick={() => putBack(entry)} aria-label={`${b.putBack}: ${what}`} className="tap-scale min-h-tap shrink-0 rounded-full bg-brand-tint px-3 text-xs font-semibold text-brand-ink">
                      {b.putBack}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {isOwner && (
            <button type="button" onClick={() => setAsking(true)} className="min-h-tap w-full rounded-full px-4 text-sm font-semibold text-status-bad">
              {b.emptyIt}
            </button>
          )}
        </>
      )}
      {asking && (
        <ConfirmSheet
          title={b.emptyAsk}
          why={b.emptyWhy}
          action={b.emptyIt}
          onConfirm={() => {
            setAsking(false)
            setProblem(null)
            actions.letGo()
            repositories.bin.empty(companyId, { idempotencyKey: `bin.empty:${crypto.randomUUID()}` }).catch((cause: unknown) => {
              console.warn('Could not empty the Bin:', cause)
              setProblem(b.emptyFailed)
            }).finally(() => void look())
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </section>
  )
}
