/** The conversation, with the app as this screen has it. */
import { useSyncExternalStore } from 'react'

import { todayIso } from '../../domain/dates/calendar'
import { useCompany } from '../context'
import { useIntake } from '../intake/Intake'
import { useAppData } from '../store'
import { type Chat, type Talk, chatFor } from './chat'
import { useAssistant } from './connect'

/** Null where there is no assistant to talk to. */
export function useChat(): { readonly chat: Chat; readonly talk: Talk } | null {
  const { companyId, profile, strings } = useCompany()
  const { actions } = useAppData()
  const { take, takeText, call, homeOf } = useIntake()
  const { assistant } = useAssistant()
  const chat = assistant === null ? null : chatFor(companyId, { assistant, actions, take, takeText, call, homeOf, profile, strings, today: () => todayIso() })
  const talk = useSyncExternalStore(chat?.watch ?? (() => () => undefined), () => chat?.now() ?? null)
  return chat === null || talk === null ? null : { chat, talk }
}
