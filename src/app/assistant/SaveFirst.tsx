/** "Save it before you go?", with the three things anybody could want to do about it. */
import { useEffect, useState } from 'react'

import { format } from '../../domain/locale/data/strings'
import { displayLabels } from '../../domain/locale/profile'
import { type DocumentCard, addressOf, draftFrom } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { Sheet } from '../../ui'
import { useCompany } from '../context'
import { shownTotalOf } from '../derive'
import { useAppData } from '../store'
import { leftBefore } from './unsaved'
import { useChat } from './useChat'

export interface SaveFirstProps {
  /** Left from the last time the app was open, rather than being left now. */
  readonly before?: boolean
  readonly onBack: () => void
  /** Nothing is waiting any more. How many were saved. */
  readonly onDone: (saved: number) => void
}

export function SaveFirst({ before = false, onBack, onDone }: SaveFirstProps) {
  const { strings, profile, companyId } = useCompany()
  const { customers } = useAppData()
  const held = useChat()
  const chat = held?.chat ?? null
  const [saving, setSaving] = useState(false)
  const s = strings.assistant.leaving
  const cards = chat?.unsaved() ?? []
  const problems = (held?.talk.entries ?? []).flatMap((entry) => (entry.kind === 'card' && entry.problem !== undefined && cards.some(({ id }) => id === entry.id) ? [entry.problem] : []))

  // Back in the conversation, where they can be changed as before.
  useEffect(() => {
    if (before && chat !== null) void chat.bringBack(leftBefore(companyId))
  }, [before, chat, companyId])

  if (chat === null || cards.length === 0) return null

  const called = (card: DocumentCard): string => {
    const total = shownTotalOf(draftFrom(card, companyId))
    return [displayLabels(profile, card.type, null).printedTitle, addressOf(card, customers)?.name, total === null ? undefined : formatMoney(total)].filter((part) => part !== undefined).join(' · ')
  }
  const save = async (): Promise<void> => {
    setSaving(true)
    // One after another: each may add the same new customer.
    for (const { id } of cards) await chat.confirm(id)
    setSaving(false)
    if (chat.unsaved().length === 0) onDone(cards.length)
  }
  const title = before ? s.before : cards.length === 1 ? s.one : format(s.many, { count: cards.length })
  return (
    <Sheet label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="mt-2 space-y-1 text-sm [overflow-wrap:anywhere]">
        {cards.map((card) => (
          <li key={card.id}>{called(card)}</li>
        ))}
      </ul>
      {!saving && problems.length > 0 && (
        <p role="alert" className="mt-3 text-[13px] font-medium text-status-bad">
          {problems[0]}
        </p>
      )}
      <button type="button" disabled={saving} onClick={() => void save()} className="raised tap-scale mt-4 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
        {saving ? strings.assistant.saving : cards.length === 1 ? s.save : s.saveAll}
      </button>
      {!saving && (
        <>
          <button
            type="button"
            onClick={() => {
              chat.leaveUnsaved()
              onDone(0)
            }}
            className="mt-2 min-h-tap w-full rounded-full px-4 text-sm font-semibold text-status-bad"
          >
            {s.no}
          </button>
          <button type="button" onClick={onBack} className="mt-1 min-h-tap w-full rounded-full px-4 text-sm font-semibold">
            {s.back}
          </button>
        </>
      )}
    </Sheet>
  )
}
