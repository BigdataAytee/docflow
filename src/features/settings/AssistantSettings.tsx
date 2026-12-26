/**
 * Settings → Data & sync: the assistant's switch, what it has cost this month
 * and everything it did, or what it still needs before there is any of that.
 */
import { useEffect, useState } from 'react'

import { sendKept, spentNow, stands, useAssistant } from '../../app/assistant/connect'
import { useCompany } from '../../app/context'
import type { LoggedAction } from '../../data/assistant'
import { format } from '../../domain/locale/data/strings'
import { WhatIsMissing } from '../assistant/NotSetUp'
import { formatMoney } from '../customers/formatMoney'
import { money } from '../../domain/money/money'
import { localDay } from '../../domain/dates/calendar'

/** Millionths of a dollar, to the cent and never shown as less than it is. */
const dollars = (micros: number): string => formatMoney(money('USD', Math.ceil(micros / 10_000)))
const FIRST = 5

export function AssistantSettings() {
  const { strings, showDate, companyId } = useCompany()
  const known = useAssistant(true)
  const { assistant, standing, asked } = known
  const [done, setDone] = useState<readonly LoggedAction[] | null>(null)
  const [all, setAll] = useState(false)
  const [changing, setChanging] = useState(false)
  const [problem, setProblem] = useState(false)
  const there = assistant !== null && standing?.ready === true
  useEffect(() => {
    if (!there) return
    let here = true
    void sendKept(companyId)
      .then(() => assistant.latest())
      .then(
        (rows) => here && setDone(rows),
        () => undefined,
      )
    return () => {
      here = false
    }
  }, [there, assistant, companyId])

  const s = strings.assistant
  // It has worked here before, so what is wrong is the connection.
  if (known.usable && standing === null) return asked === 'unreachable' && done === null ? <p className="glass rounded-2xl p-4 text-xs">{s.costUnknown}</p> : null
  if (assistant === null || standing === null || !standing.ready) {
    if (assistant !== null && standing === null && asked !== 'unreachable') return null
    return (
      <div className="glass space-y-2 rounded-2xl p-4 text-xs">
        <h3 className="text-sm font-semibold">{s.setup.title}</h3>
        <WhatIsMissing known={known} />
      </div>
    )
  }
  const { on, owner, spent, limit } = standing
  const share = limit === 0 ? 1 : Math.min(1, spent / limit)
  const turn = (): void => {
    setChanging(true)
    setProblem(false)
    assistant
      .turn(!on)
      .then(
        (next) => {
          stands(next)
          spentNow(next.spent, next.limit)
        },
        () => setProblem(true),
      )
      .finally(() => setChanging(false))
  }
  return (
    <div className="glass rounded-2xl p-4">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!owner || changing}
        onClick={turn}
        className="flex min-h-tap w-full items-center justify-between gap-3 text-start text-sm font-semibold"
      >
        {s.switch}
        <span
          aria-hidden
          className={`grid h-6 w-10 shrink-0 items-center rounded-full px-0.5 motion-safe:transition-colors ${on ? 'bg-status-good' : 'bg-ink/20'}`}
        >
          <span className={`block size-5 rounded-full bg-surface motion-safe:transition-transform ${on ? 'translate-x-4' : ''}`} />
        </span>
      </button>
      <p className="mt-1 text-xs opacity-70">{s.switchWhat}</p>
      {!owner && <p className="mt-1 text-xs opacity-70">{s.switchOwner}</p>}
      {problem && (
        <p role="alert" className="mt-2 text-xs font-medium">
          {s.problems['unreachable']}
        </p>
      )}
      <p className="mt-3 text-xs font-medium tabular-nums">{format(share >= 1 ? s.costSpent : s.cost, { spent: dollars(spent), limit: dollars(limit) })}</p>
      <div aria-hidden className="recessed mt-1 h-1.5 overflow-hidden rounded-full">
        <div className={`h-full rounded-full ${share >= 0.9 ? 'bg-status-warn' : 'bg-brand'}`} style={{ width: `${share * 100}%` }} />
      </div>
      {done !== null && (
        <>
          <h3 className="mt-4 text-xs font-semibold">{s.done}</h3>
          {done.length === 0 && <p className="mt-1 text-xs opacity-70">{s.doneNothing}</p>}
          <ul className="mt-1 space-y-1 text-xs">
            {done.slice(0, all ? undefined : FIRST).map((row) => (
              <li key={row.id} className="flex justify-between gap-3">
                <span className="min-w-0 [overflow-wrap:anywhere]">{format(s.did[row.did] ?? '{label}', { label: row.label })}</span>
                <span className="shrink-0 tabular-nums opacity-70">{showDate(localDay(row.at))}</span>
              </li>
            ))}
          </ul>
          {done.length > FIRST && !all && (
            <button type="button" onClick={() => setAll(true)} className="min-h-tap text-xs font-semibold text-brand-ink">
              {s.seeAll}
            </button>
          )}
        </>
      )}
    </div>
  )
}
