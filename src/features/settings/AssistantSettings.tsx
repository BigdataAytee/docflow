/**
 * Settings → Data & sync: the assistant's switch, what
 * the owner wants from it every time and everything it did, or why it cannot answer here.
 */
import { useEffect, useState } from 'react'

import { sendKept, stands, useAssistant } from '../../app/assistant/connect'
import { useCompany } from '../../app/context'
import { type LoggedAction, NoAnswer } from '../../data/assistant'
import { format } from '../../domain/locale/data/strings'
import { WhatIsMissing } from '../assistant/NotSetUp'
import { MySettings } from '../assistant/MySettings'
import { localDay } from '../../domain/dates/calendar'

const FIRST = 5

export function AssistantSettings() {
  const { strings, showDate, companyId } = useCompany()
  const known = useAssistant(true)
  const { assistant, standing, asked } = known
  const [done, setDone] = useState<readonly LoggedAction[] | null>(null)
  const [all, setAll] = useState(false)
  const [changing, setChanging] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [mine, setMine] = useState(false)
  const there = assistant !== null && standing !== null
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
  // It has worked here before, so it is only just now that it does not.
  if (known.usable && standing === null) return asked === 'unreachable' && done === null ? <p className="glass rounded-2xl p-4 text-xs">{s.problems[known.why ?? 'failed'] ?? s.problems['failed']}</p> : null
  if (assistant === null || standing === null) {
    if (assistant !== null && standing === null && asked !== 'unreachable') return null
    return (
      <div className="glass space-y-2 rounded-2xl p-4 text-xs">
        <h3 className="text-sm font-semibold">{s.setup.title}</h3>
        <WhatIsMissing known={known} />
      </div>
    )
  }
  const { on, owner } = standing
  const turn = (): void => {
    setChanging(true)
    setProblem(null)
    assistant
      .turn(!on)
      .then(
        stands,
        (cause: unknown) => setProblem(cause instanceof NoAnswer ? cause.reason : 'failed'),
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
      {problem !== null && (
        <p role="alert" className="mt-2 text-xs font-medium">
          {s.problems[problem] ?? s.problems['failed']}
        </p>
      )}
      {on && (
        <button type="button" onClick={() => setMine(true)} className="raised tap-scale mt-3 min-h-tap rounded-full bg-surface px-4 text-sm font-semibold">
          {s.mine.title}
        </button>
      )}
      {mine && <MySettings onClose={() => setMine(false)} />}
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
