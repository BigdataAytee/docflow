/**
 * "ADD IT TO YOUR REQUESTS?", over the chat and never a part of it (owner,
 * 29 Dec 2026): yes, no, or its number put right first. One thing at a time.
 */
import { useState } from 'react'

import { NameField } from '../../features/requests/CallIt'
import { format } from '../../domain/locale/data/strings'
import { Sheet } from '../../ui'
import { useCompany } from '../context'
import type { Ask, Chat } from './chat'

export function AskToKeep({ ask, chat, onYes }: { readonly ask: Ask; readonly chat: Chat; readonly onYes: (name: string) => void }) {
  const { strings } = useCompany()
  const s = strings.assistant
  const [typed, setTyped] = useState<string | null>(null)
  const found = chat.numberOn(ask.fileIds)
  const name = typed ?? found ?? ''
  const title = ask.into !== undefined ? format(s.already.page, { number: ask.into }) : ask.wanted === true ? s.keepRequest : s.enquiry
  const saving = ask.busy === true
  // No way past it but an answer: a tap beside it would be a no nobody meant.
  return (
    <Sheet label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mb-3 mt-1 line-clamp-2 text-[13px] opacity-70 [overflow-wrap:anywhere]">{chat.fileNames(ask.fileIds).join(', ')}</p>
      {ask.into !== undefined ? (
        <p className="text-[13px]">{s.already.pageWhat}</p>
      ) : (
        <NameField
          found={found}
          value={name}
          onChange={(next) => {
            setTyped(next)
            chat.callAs(ask.fileIds, next)
          }}
          onDone={() => onYes(name)}
        />
      )}
      {ask.problem !== undefined && (
        <p role="alert" className="mt-3 text-[13px] font-medium text-status-bad">
          {ask.problem}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={saving} onClick={() => onYes(name)} className="raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white">
          {saving ? s.saving : ask.into === undefined ? s.keepYes : s.already.pageYes}
        </button>
        <button type="button" disabled={saving} onClick={() => chat.leave(ask.id)} className="raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold">
          {s.notNow}
        </button>
      </div>
    </Sheet>
  )
}
