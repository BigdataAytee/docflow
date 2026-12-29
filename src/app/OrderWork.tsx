/** On a purchase order: its invoice and its waybill, each made, or one tap from being made. */
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../data/repositories'
import { format } from '../domain/locale/data/strings'
import { labelInSentence } from '../domain/locale/profile'
import type { Work } from '../domain/requests/orderWork'
import { saidOf } from '../features/jobs/words'
import { Icon, TYPE_PALETTE } from '../ui'
import { useCompany } from './context'
import { documentPath } from './paths'
import { useDoJob } from './useDoJob'

export function OrderWork({ work, today, onFinished }: { readonly work: Work<DocumentRecord>; readonly today: string; readonly onFinished: (done: boolean) => void }) {
  const { profile, strings } = useCompany()
  const words = strings.jobs
  const { act, problem } = useDoJob(today)
  const navigate = useNavigate()
  if (work.finished)
    return (
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="opacity-70">{words.finished}</span>
        <button type="button" onClick={() => onFinished(false)} className="min-h-tap rounded-full px-3 text-xs font-semibold">
          {words.undo}
        </button>
      </p>
    )
  const kinds = ['invoice', 'waybill'] as const
  const isDone = kinds.every((kind) => work[kind].step === 'done')
  return (
    <section aria-label={isDone ? words.allDone : words.title} className="glass mt-3 rounded-2xl p-3">
      <h2 className="text-sm font-semibold">{isDone ? words.allDone : words.title}</h2>
      <ul className="mt-1">
        {kinds.map((kind) => {
          const { step, document } = work[kind]
          const label = labelInSentence(profile, kind)
          const doing =
            step !== 'done' ? act({ kind, id: work.order.id, work }) : document === undefined ? undefined : { label: format(words.open, { label }), go: () => navigate(documentPath(document.id)) }
          return (
            <li key={kind} className="flex min-h-tap flex-wrap items-center gap-2 py-1">
              <span aria-hidden="true" className="shrink-0" style={{ color: step === 'done' ? 'var(--money-in)' : TYPE_PALETTE[kind].ink }}>
                <Icon name={step === 'done' ? 'check' : TYPE_PALETTE[kind].icon} size={1.1} />
              </span>
              <span className="min-w-[8rem] flex-1 text-sm">{saidOf(kind, work, strings, profile)}</span>
              {doing !== undefined ? (
                <button type="button" onClick={doing.go} className={`tap-scale min-h-tap rounded-full px-4 text-xs font-semibold ${step === 'done' ? '' : 'bg-brand text-white'}`}>
                  {doing.label}
                </button>
              ) : (
                kind === 'waybill' && step !== 'done' && <span className="text-xs opacity-70">{format(words.first, { label: labelInSentence(profile, 'invoice') })}</span>
              )}
            </li>
          )
        })}
      </ul>
      {problem !== null && (
        <p role="alert" className="mt-1 text-xs text-status-bad">
          {problem}
        </p>
      )}
      {!isDone && (
        <div className="mt-1 border-t border-edge/5 pt-1">
          <button type="button" onClick={() => onFinished(true)} className="min-h-tap rounded-full px-1 text-xs font-semibold">
            {words.finish}
          </button>
          <p className="px-1 text-[11px] opacity-70">{words.finishWhy}</p>
        </div>
      )}
    </section>
  )
}
