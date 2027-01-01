/**
 * Before anything issued is cancelled: its own number typed, and why (owner,
 * 1 Jan 2027). Both, or the button does not go, and the two labels say so.
 */
import { useState } from 'react'

import { useCompany } from '../app/context'
import { format } from '../domain/locale/data/strings'

export interface SayWhyProps {
  /** The number of what is being cancelled, as it is printed. */
  readonly reference: string
  /** What the red button does, in words: "Cancel waybill". */
  readonly action: string
  /** Waited for: one that failed can be pressed again. */
  readonly onConfirm: (reason: string) => void | Promise<unknown>
}

/** As a person types it: no matter the capitals or a space too many. */
const plain = (text: string): string => text.replace(/\s+/g, '').toLocaleLowerCase()

export function SayWhy({ reference, action, onConfirm }: SayWhyProps) {
  const { strings } = useCompany()
  const v = strings.voidIt
  const [typed, setTyped] = useState('')
  const [reason, setReason] = useState('')
  const [sent, setSent] = useState(false)
  const isReady = !sent && plain(typed) === plain(reference) && reason.trim() !== ''
  const typeIt = format(v.typeIt, { reference })

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (!isReady) return
        setSent(true)
        void Promise.resolve(onConfirm(reason.trim())).finally(() => setSent(false))
      }}
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium opacity-70">{v.reason}</span>
        <input value={reason} onChange={(event) => setReason(event.target.value)} aria-label={v.reason} maxLength={300} className="sunken min-h-tap w-full rounded-lg px-3 text-sm" />
        <span className="mt-1 block text-xs opacity-70">{v.reasonHint}</span>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium opacity-70">{typeIt}</span>
        <input value={typed} onChange={(event) => setTyped(event.target.value)} aria-label={typeIt} autoCapitalize="characters" autoComplete="off" spellCheck={false} className="sunken min-h-tap w-full rounded-lg px-3 text-sm" />
      </label>
      <button type="submit" disabled={!isReady} className="min-h-tap w-full rounded-xl bg-status-bad px-4 text-sm font-semibold text-white disabled:opacity-60">
        {action}
      </button>
    </form>
  )
}
