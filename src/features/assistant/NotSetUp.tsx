/** Why the assistant cannot answer here, said plainly. */
import { useNavigate } from 'react-router-dom'

import { type Known, askStanding } from '../../app/assistant/connect'
import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import { PageHeader, SkeletonList } from '../../ui'

export function WhatIsMissing({ known }: { known: Known }) {
  const { strings } = useCompany()
  const s = strings.assistant.setup
  const { assistant, standing, why } = known
  if (assistant === null) return <p>{s.account}</p>
  if (standing === null) {
    if (why === 'signed_out') return <p>{s.signedOut}</p>
    return <p>{why === null || why === 'unreachable' || why === 'slow' ? s.unreachable : format(s.refused, { why })}</p>
  }
  return null
}

export function NotSetUp({ known }: { known: Known }) {
  const { strings } = useCompany()
  const navigate = useNavigate()
  const s = strings.assistant.setup
  const asking = known.assistant !== null && (known.asked === 'not yet' || known.asked === 'asking')
  return (
    <div>
      <PageHeader title={strings.assistant.title} onBack={() => navigate(-1)} backLabel={strings.common.back} />
      <div className="mx-auto w-full max-w-2xl px-4 py-5">
        {asking ? (
          <SkeletonList rows={2} />
        ) : (
          <section className="glass-solid space-y-3 rounded-2xl p-4 text-sm leading-relaxed">
            <h2 className="text-base font-bold">{s.title}</h2>
            <p>{s.what}</p>
            <WhatIsMissing known={known} />
            <p className="opacity-70">{s.rest}</p>
            {known.assistant !== null && (
              <button type="button" onClick={() => void askStanding(true)} className="raised tap-scale min-h-tap rounded-full bg-surface px-5 font-semibold">
                {strings.common.retry}
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
