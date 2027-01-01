/**
 * For a few seconds after something is deleted: what it was, and Undo. Left
 * alone it goes by itself, and the thing is in the Bin (Settings) for 30 days.
 */
import { useEffect, useState } from 'react'

import { whatItWas } from '../features/bin/words'
import { format } from '../domain/locale/data/strings'
import { useCompany } from './context'
import { useAppData } from './store'

const FOR_MS = 8_000

export function UndoBar() {
  const { profile, strings } = useCompany()
  const { deleted, refused, isOwner, actions } = useAppData()
  const [hasFailed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    if (deleted === null && !refused) return
    const over = setTimeout(actions.letGo, FOR_MS)
    return () => clearTimeout(over)
  }, [deleted, refused, actions])

  const problem = refused ? (isOwner ? strings.bin.notDeleted : strings.bin.ownersOnly) : hasFailed ? strings.bin.putBackFailed : null
  if (deleted === null && problem === null) return null
  return (
    <div role="status" className="glass-solid fixed inset-x-0 bottom-24 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-full py-1.5 pe-1.5 ps-5 text-sm font-semibold">
      <span className={`min-w-0 ${problem === null ? 'truncate' : 'py-2 pe-3'}`}>{problem ?? (deleted !== null && format(strings.bin.deleted, { what: whatItWas(strings, profile, deleted) }))}</span>
      {problem === null && deleted !== null && (
        <button
          type="button"
          onClick={() => {
            actions.restore(deleted).catch((cause: unknown) => {
              console.warn('Could not put it back:', cause)
              setFailed(true)
            })
          }}
          className="tap-scale min-h-tap shrink-0 rounded-full bg-brand-tint px-4 text-sm font-semibold text-brand-ink"
        >
          {strings.bin.undo}
        </button>
      )}
    </div>
  )
}
