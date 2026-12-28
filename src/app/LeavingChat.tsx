/**
 * Asks whoever leaves the chat about a document in it that is not saved
 * (owner, 28 Dec 2026). Here and not on the chat's own screen, so that every
 * way out is the same: its Back, the phone's Back, a button to somewhere else.
 */
import { type ComponentType, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import type { SaveFirstProps } from './assistant/SaveFirst'
import { anyUnsaved, leftBefore } from './assistant/unsaved'
import { useCompany } from './context'
import { ASSISTANT } from './paths'
import { useAppData } from './store'

const SAID_MS = 4_000

export function LeavingChat() {
  const { companyId, strings } = useCompany()
  const { loading } = useAppData()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [asking, setAsking] = useState<'now' | 'before' | null>(null)
  const [said, setSaid] = useState(false)
  // It comes with the chat, and nobody who never opens that fetches it.
  const [Question, setQuestion] = useState<ComponentType<SaveFirstProps> | null>(null)
  const last = useRef(pathname)
  const looked = useRef(false)

  useEffect(() => {
    const from = last.current
    last.current = pathname
    if (from === ASSISTANT && pathname !== ASSISTANT && anyUnsaved()) setAsking('now')
    else if (from !== ASSISTANT && pathname === ASSISTANT) setAsking(null)
  }, [pathname])
  // Closed by the phone, or by hand, the last time.
  useEffect(() => {
    if (loading || looked.current) return
    looked.current = true
    if (!anyUnsaved() && leftBefore(companyId).length > 0) setAsking('before')
  }, [loading, companyId])
  useEffect(() => {
    if (asking === null || Question !== null) return
    import('./assistant/SaveFirst').then(
      ({ SaveFirst }) => setQuestion(() => SaveFirst),
      (cause: unknown) => console.warn('The question did not arrive:', cause),
    )
  }, [asking, Question])
  useEffect(() => {
    if (!said) return
    const over = setTimeout(() => setSaid(false), SAID_MS)
    return () => clearTimeout(over)
  }, [said])

  return (
    <>
      {asking !== null && Question !== null && (
        <Question
          before={asking === 'before'}
          onBack={() => {
            setAsking(null)
            if (pathname !== ASSISTANT) navigate(ASSISTANT)
          }}
          onDone={(saved) => {
            setAsking(null)
            setSaid(saved > 0)
          }}
        />
      )}
      {said && (
        <p role="status" className="glass-solid pointer-events-none fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90vw] rounded-full px-5 py-3 text-sm font-semibold">
          {strings.assistant.leaving.saved}
        </p>
      )}
    </>
  )
}
