/**
 * SOMETHING IS ON ITS WAY IN, said over whatever is open until the request it
 * becomes is there to say so itself. A large photo on a slow phone takes a
 * moment to be handed over, and until it was the screen did nothing at all.
 */
import { useEffect, useState } from 'react'

import { Moving } from '../../features/requests/Reading'
import { useCompany } from '../context'
import { useArriving } from './live'

/** Sooner than this it has landed, and a flash of a message helps nobody. */
const SOON_MS = 80

export function Arriving() {
  const { strings } = useCompany()
  const arriving = useArriving() > 0
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!arriving) return setShown(false)
    const timer = setTimeout(() => setShown(true), SOON_MS)
    return () => clearTimeout(timer)
  }, [arriving])
  if (!shown || !arriving) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
      <div role="status" className="raised w-56 rounded-2xl bg-surface p-3 text-center text-sm font-semibold">
        {strings.requests.arriving}
        <div
          role="progressbar"
          aria-label={strings.requests.arriving}
          aria-valuetext={strings.requests.arriving}
          className="recessed relative mt-2 h-1.5 overflow-hidden rounded-full"
        >
          <Moving />
        </div>
      </div>
    </div>
  )
}
