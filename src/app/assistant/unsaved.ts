/**
 * DOCUMENTS MADE IN THE CHAT THAT NOBODY HAS SAVED YET (owner, 28 Dec 2026).
 *
 * Whoever leaves is asked first (`LeavingChat.tsx`). A phone that closes the
 * tab asks nobody, so they are also written down on this device and asked
 * about the next time. Apart from the chat, so that asking costs Home nothing.
 */
import type { DocumentCard } from '../../features/assistant/cards'

const KEY = 'docflow.assistantUnsaved'

let waiting: () => boolean = () => false
export const unsavedIs = (tell: () => boolean): void => {
  waiting = tell
}
/** In the conversation going on now, and not said no to. */
export const anyUnsaved = (): boolean => waiting()

/** `chat` is the conversation it is in, which may have been kept as well. */
export type LeftCard = DocumentCard & { readonly chat?: string }
type Held = Readonly<Record<string, readonly LeftCard[]>>

/** By business: two people may share a computer, and neither is shown the other's. */
function held(): Held {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')
    return typeof kept === 'object' && kept !== null ? (kept as Held) : {}
  } catch {
    return {}
  }
}

/** From the last time, for this business and no other. */
export function leftBefore(companyId: string): readonly LeftCard[] {
  const cards = held()[companyId]
  return Array.isArray(cards) ? cards : []
}

const stay = (event: BeforeUnloadEvent): void => event.preventDefault()

/** Whoever is signed out has nothing open here. What is written down waits for them. */
export const stopHolding = (): void => window.removeEventListener('beforeunload', stay)

/** Written down as they change, and closing the tab is asked about while there are any. */
export function writeDown(companyId: string, cards: readonly DocumentCard[], chat: string): void {
  if (cards.length > 0) window.addEventListener('beforeunload', stay)
  else window.removeEventListener('beforeunload', stay)
  const { [companyId]: _, ...others } = held()
  // The files themselves are gone with the page; what was made from them is not.
  const all: Held = cards.length === 0 ? others : { ...others, [companyId]: cards.map((card) => ({ ...card, fileIds: [], chat })) }
  try {
    if (Object.keys(all).length === 0) globalThis.localStorage?.removeItem(KEY)
    else globalThis.localStorage?.setItem(KEY, JSON.stringify(all))
  } catch {
    // No room, or private browsing: the browser still asks before it closes.
  }
}
