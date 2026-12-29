/** Jobs, a row each: what it is for, what it wants, and the button that does it where there is one. */
import { useCompany } from '../../app/context'
import type { DocumentRecord } from '../../data/repositories'
import type { Job } from '../../domain/requests/orderWork'
import { titleOf } from '../../domain/requests/title'
import type { RequestRecord } from '../../domain/requests/types'
import { Icon, type IconName, TYPE_PALETTE } from '../../ui'
import { saidOf } from './words'

const PAPER = { invoice: 'invoice', waybill: 'waybill', answer: 'quotation' } as const

export interface JobRowsProps {
  readonly jobs: readonly Job<DocumentRecord>[]
  readonly nameOf: (customerId: string | undefined) => string | undefined
  readonly onOpen: (id: string) => void
  /** What one tap does about it, or nothing where nothing can be done yet. */
  readonly act?: (job: Job<DocumentRecord>) => { readonly label: string; readonly go: () => void } | undefined
}

export function JobRows({ jobs, nameOf, onOpen, act }: JobRowsProps) {
  const { profile, showDate, strings } = useCompany()
  const who = (one: RequestRecord | undefined): string | undefined => nameOf(one?.customerId) || one?.buyerName || undefined
  return (
    <ul className="glass overflow-hidden rounded-[18px]">
      {jobs.map((job) => {
        const record = job.kind === 'answer' ? job.request : job.work.order
        const said = job.kind === 'answer' ? strings.requests.notQuoted : saidOf(job.kind, job.work, strings, profile)
        const from = who(record) ?? (job.kind === 'answer' ? undefined : (who(job.work.of) ?? nameOf(job.work.quotation?.customerId)))
        const doing = act?.(job)
        const icon: IconName = TYPE_PALETTE[PAPER[job.kind]].icon
        return (
          <li key={`${job.kind}:${job.id}`} className="flex flex-wrap items-center gap-x-2 border-b border-edge/5 pe-3 last:border-0">
            <button type="button" onClick={() => onOpen(job.id)} aria-label={`${titleOf(record)}: ${said}`} className="flex min-h-tap min-w-[11rem] flex-1 items-center gap-2.5 p-3 text-start">
              <span aria-hidden="true" className="raised-soft grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[10px] bg-surface" style={{ color: TYPE_PALETTE[PAPER[job.kind]].ink }}>
                <Icon name={icon} size={0.95} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold [overflow-wrap:anywhere]">{said}</span>
                <span className="block text-[11px] opacity-70 [overflow-wrap:anywhere]">
                  {[titleOf(record), from, job.kind === 'answer' && record.deadlineAt ? `${strings.requests.deadline} ${showDate(record.deadlineAt)}` : undefined].filter(Boolean).join(' · ')}
                </span>
              </span>
            </button>
            {doing !== undefined && (
              <button type="button" onClick={doing.go} aria-label={`${doing.label}: ${titleOf(record)}`} className="glass-pill tap-scale my-2 ms-auto min-h-tap rounded-full px-4 text-xs font-semibold text-brand-ink">
                {doing.label}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
