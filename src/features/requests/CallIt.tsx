/**
 * "IS THIS ITS NUMBER?" (owner, 29 Dec 2026). The RFQ or PR number found on a
 * request, shown to be agreed to or put right before it is what the request is
 * called; or, where none was found, asked for. Never insisted on.
 */
import { useId, useState } from 'react'

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import type { RequestRecord } from '../../domain/requests/types'
import { toCall } from './details'

const MAIN = 'raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-60'
const OTHER = 'raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold'

/** The question and its answer. What was found is the answer already, until it is changed. */
export function NameField({ found, value, onChange, onDone, focus = false }: { readonly focus?: boolean; readonly found: string | undefined; readonly value: string; readonly onChange: (next: string) => void; readonly onDone?: () => void }) {
  const { strings } = useCompany()
  const s = strings.requests
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-[13px]">
        {found === undefined ? s.callNone : s.callFound}
      </label>
      <input
        id={id}
        value={value}
        autoFocus={focus}
        placeholder={s.callHint}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing || onDone === undefined) return
          event.preventDefault()
          onDone()
        }}
        className="recessed mt-1 min-h-tap w-full rounded-lg px-3 text-[15px] font-semibold"
      />
    </div>
  )
}

/**
 * On a request that is kept: asked until it is answered, and in nobody's way.
 * Shown as words, with a box only for whoever taps to change it: a request is
 * read, not filled in.
 */
export function CallIt({ request, onCall, className = '' }: { readonly request: RequestRecord; readonly onCall: (name: string) => void; readonly className?: string }) {
  const { strings } = useCompany()
  const s = strings.requests
  const [typed, setTyped] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const ask = toCall(request)
  if (ask === null) return null
  const name = typed ?? ask.found ?? ''
  const save = (): void => {
    if (name.trim() !== '') onCall(name)
  }
  return (
    <section aria-label={s.callTitle} className={`glass rounded-2xl p-3 ${className}`}>
      {writing ? (
        <NameField focus found={ask.found} value={name} onChange={setTyped} onDone={save} />
      ) : (
        <>
          <p className="text-[13px]">{ask.found === undefined ? s.callNone : s.callFound}</p>
          {ask.found !== undefined && <p className="mt-1 text-[15px] font-semibold [overflow-wrap:anywhere]">{ask.found}</p>}
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!writing && ask.found === undefined ? (
          <button type="button" onClick={() => setWriting(true)} className={MAIN}>
            {s.callGive}
          </button>
        ) : (
          <button type="button" disabled={name.trim() === ''} onClick={save} className={MAIN}>
            {writing ? s.callSave : s.callYes}
          </button>
        )}
        {!writing && ask.found !== undefined && (
          <button type="button" onClick={() => setWriting(true)} className={OTHER}>
            {s.callChange}
          </button>
        )}
        <button type="button" onClick={() => onCall('')} className={OTHER}>
          {format(s.callLeave, { number: request.number })}
        </button>
      </div>
    </section>
  )
}
