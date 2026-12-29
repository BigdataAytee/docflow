/** On Home, under the search: how many jobs are waiting, the first of them, and the way to the rest. */
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../data/repositories'
import { format } from '../domain/locale/data/strings'
import type { Job } from '../domain/requests/orderWork'
import { JobRows } from '../features/jobs/JobRows'
import { useCompany } from './context'
import { JOBS, requestPath } from './paths'
import { useAppData } from './store'

const SHOWN = 3

/** One of each kind before two of any, so a week of bills does not hide the first request. */
function firstOf(jobs: readonly Job<DocumentRecord>[]): readonly Job<DocumentRecord>[] {
  const each = (['invoice', 'waybill', 'answer'] as const).flatMap((kind) => jobs.find((job) => job.kind === kind) ?? [])
  const chosen = new Set([...each, ...jobs].slice(0, Math.max(SHOWN, each.length)))
  return jobs.filter((job) => chosen.has(job)).slice(0, SHOWN)
}

export function JobsCard({ jobs }: { readonly jobs: readonly Job<DocumentRecord>[] }) {
  const { strings } = useCompany()
  const { customers } = useAppData()
  const navigate = useNavigate()
  const words = strings.jobs
  const said = jobs.length === 1 ? words.one : format(words.count, { count: String(jobs.length) })
  return (
    <section className="pt-3" aria-label={words.title}>
      <div className="mb-2 flex items-center gap-2 px-0.5">
        <h2 className="flex-1 text-[13px] font-semibold">{said}</h2>
        {jobs.length > SHOWN && (
          <button type="button" onClick={() => navigate(JOBS)} className="min-h-tap rounded-full px-3 text-xs font-semibold text-brand-ink">
            {format(words.seeAll, { count: String(jobs.length) })}
          </button>
        )}
      </div>
      <JobRows jobs={firstOf(jobs)} nameOf={(id) => customers.find((customer) => customer.id === id)?.name} onOpen={(id) => navigate(requestPath(id))} />
    </section>
  )
}
