/**
 * A CONVERSATION AS IT IS KEPT, to be gone back to (owner, 30 Dec 2026). All of
 * it is plain: no file is in it, only the words that were read off one, and
 * only as much of what was sent as would be sent again.
 */
import type { AssistantMessage } from '../../data/assistant'
import type { Card, DocumentCard } from '../../features/assistant/cards'
import type { Contact } from '../../features/contacts/contact'
import type { Entry, Given } from './chat'
import type { ThreadsKept } from './threads'

export interface KeptChat {
  readonly entries: readonly Entry[]
  readonly cards: readonly Card[]
  readonly messages: readonly AssistantMessage[]
  readonly notes: readonly string[]
  readonly said: readonly string[]
  readonly names: readonly (readonly [string, string])[]
  readonly threads: ThreadsKept
  readonly state: string
  readonly files: readonly Omit<Given, 'file'>[]
  readonly saved: readonly (readonly [string, string])[]
  readonly requestOfFile: readonly (readonly [string, string])[]
  readonly declined: readonly string[]
  readonly left: readonly string[]
  readonly contacts: readonly (readonly [string, Contact])[]
  readonly counted: number
  readonly seen: readonly string[]
  readonly known: readonly string[]
  /** When anything was last said in it. */
  readonly at: number
}

/** Whatever was half done when it was put away is not being done any more. */
export const settledEntries = (entries: readonly Entry[]): Entry[] =>
  entries.map((entry) =>
    entry.kind === 'card' && entry.state === 'saving' ? { ...entry, state: 'shown' } : entry.kind === 'contact' && entry.state === 'saving' ? { ...entry, state: 'failed' } : entry,
  )

/** The file is not kept, so a card says it answers only what is in Requests already, or was words. */
export const cardAsKept = (card: Card, canKeep: (fileId: string) => boolean): Card => (card.kind === 'document' ? ({ ...card, fileIds: card.fileIds.filter(canKeep) } satisfies DocumentCard) : card)

const MOST = 80
export const oneLine = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > MOST ? `${line.slice(0, MOST).trimEnd()}…` : line
}
