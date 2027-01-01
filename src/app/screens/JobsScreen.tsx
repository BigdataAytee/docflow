/** Every job waiting, by what it wants: bills, then waybills, then requests to quote. */
import { useNavigate, useSearchParams } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { pluralLabel } from '../../domain/locale/profile'
import { JobRows } from '../../features/jobs/JobRows'
import { EmptyState, PageHeader, SkeletonList } from '../../ui'
import { useCompany } from '../context'
import { HOME, JOBS, requestPath } from '../paths'
import { useAppData } from '../store'
import { useDoJob } from '../useDoJob'
import { useGoBack } from '../useGoBack'
import { useJobs } from '../useJobs'
import { type Standing } from '../standing'
import { useStanding } from '../useStanding'

/** The ones one of Home's lines counted, or undefined for all of them. */
function counted(show: string | null, { dueToday, dueTomorrow, late, unquoted, toBill }: Standing): { readonly show: 'today' | 'tomorrow' | 'due' | 'late' | 'unquoted' | 'toBill'; readonly ids: ReadonlySet<string> } | undefined {
  const due = new Set([...(dueToday?.ids ?? []), ...(dueTomorrow?.ids ?? [])])
  const sets = { today: dueToday?.ids, tomorrow: dueTomorrow?.ids, due, late: late?.ids, unquoted: unquoted?.ids, toBill: toBill?.ids }
  return show !== null && Object.hasOwn(sets, show) ? { show: show as keyof typeof sets, ids: sets[show as keyof typeof sets] ?? new Set() } : undefined
}

export function JobsScreen() {
  const { profile, strings } = useCompany()
  const { customers } = useAppData()
  const { jobs: all } = useJobs()
  const some = counted(useSearchParams()[0].get('show'), useStanding())
  const jobs = some === undefined || all === null ? all : all.filter(({ id }) => some.ids.has(id))
  const { act, problem } = useDoJob()
  const goBack = useGoBack(HOME)
  const navigate = useNavigate()
  const words = strings.jobs

  if (jobs === null) {
    return (
      <div className="px-4 py-6">
        <SkeletonList rows={4} label={strings.common.loading} />
      </div>
    )
  }
  const groups = [
    { kind: 'invoice', title: format(words.toMake, { label: pluralLabel(profile, 'invoice') }) },
    { kind: 'waybill', title: format(words.toMake, { label: pluralLabel(profile, 'waybill') }) },
    { kind: 'answer', title: words.toQuote },
  ] as const
  return (
    <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <PageHeader
        title={some === undefined ? words.title : words.only[some.show]}
        onBack={goBack}
        backLabel={strings.common.back}
        {...(jobs.length === 0 ? {} : { subtitle: jobs.length === 1 ? words.one : format(words.count, { count: String(jobs.length) }) })}
      />
      <div className="space-y-5 px-4 pt-4">
        {problem !== null && (
          <p role="alert" className="text-xs text-status-bad">
            {problem}
          </p>
        )}
        {some !== undefined && (
          <button type="button" onClick={() => navigate(JOBS, { replace: true })} className="glass-pill min-h-tap rounded-full px-4 text-xs font-semibold text-brand-ink">
            {strings.lists.showAll}
          </button>
        )}
        {jobs.length === 0 && <EmptyState title={words.none} body={words.noneBody} />}
        {groups.map(({ kind, title }) => {
          const these = jobs.filter((job) => job.kind === kind)
          return these.length === 0 ? null : (
            <section key={kind} aria-label={title}>
              <h2 className="mb-2 px-0.5 text-sm font-semibold">
                {title} <span className="opacity-70">· {these.length}</span>
              </h2>
              <JobRows jobs={these} nameOf={(id) => customers.find((customer) => customer.id === id)?.name} onOpen={(id) => navigate(requestPath(id))} act={act} />
            </section>
          )
        })}
      </div>
    </div>
  )
}
