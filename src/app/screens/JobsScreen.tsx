/** Every job waiting, by what it wants: bills, then waybills, then requests to quote. */
import { useNavigate } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { pluralLabel } from '../../domain/locale/profile'
import { JobRows } from '../../features/jobs/JobRows'
import { EmptyState, PageHeader, SkeletonList } from '../../ui'
import { useCompany } from '../context'
import { HOME, requestPath } from '../paths'
import { useAppData } from '../store'
import { useDoJob } from '../useDoJob'
import { useGoBack } from '../useGoBack'
import { useJobs } from '../useJobs'

export function JobsScreen() {
  const { profile, strings } = useCompany()
  const { customers } = useAppData()
  const { jobs } = useJobs()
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
        title={words.title}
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
