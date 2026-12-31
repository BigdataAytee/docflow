/**
 * The assistant, as the app sees it: something that answers a conversation,
 * says how much of today's free allowance is gone, and keeps a list of what it did.
 */

import type { Contact } from '../features/contacts/contact'

/** A piece of a message. What the model said is handed back exactly as it came. */
export interface AssistantBlock {
  readonly type: string
  readonly [key: string]: unknown
}
export interface AssistantMessage {
  readonly role: 'user' | 'assistant'
  readonly content: string | readonly AssistantBlock[]
}

export interface AssistantAnswer {
  readonly content: readonly AssistantBlock[]
  /** It asked for something to be looked up, and waits for it. */
  readonly more: boolean
  readonly spent: number
  readonly limit: number
}

/** What is spent and the limit are Neurons, Cloudflare's measure, today by the clock in Greenwich. */
export interface AssistantStanding {
  readonly on: boolean
  /** Whether this person may switch it, for the whole business. */
  readonly owner: boolean
  readonly spent: number
  readonly limit: number
  /** What the owner wants done every time, in their own words. */
  readonly told?: string
  /** What this person has put right or asked for every time. The owner's are for the whole business. */
  readonly learned?: readonly string[]
}

export type AssistantDid =
  | 'draft_created'
  | 'draft_changed'
  | 'request_created'
  | 'customer_added'
  | 'linked'
  | 'pdf_made'
  | 'email_drafted'

export interface AssistantAction {
  readonly did: AssistantDid
  readonly subjectType: 'document' | 'request' | 'customer'
  readonly subjectId: string
  readonly label: string
}
export interface LoggedAction extends AssistantAction {
  readonly id: string
  readonly at: string
}

/** It did not answer, and which of the reasons it was. */
export class NoAnswer extends Error {
  constructor(readonly reason: string) {
    super(`the assistant did not answer: ${reason}`)
    this.name = 'NoAnswer'
  }
}

export interface Assistant {
  /** `about` names the conversation, so that its start is not worked through afresh each time. `tell` hears the words so far as they are written. */
  ask(messages: readonly AssistantMessage[], signal: AbortSignal, about: string, tell?: (soFar: string) => void): Promise<AssistantAnswer>
  standing(): Promise<AssistantStanding>
  /** For the whole business. The server refuses anybody but its owner. */
  turn(on: boolean): Promise<AssistantStanding>
  /** What it is to do every time, for the whole business. The server refuses anybody but its owner. */
  tell(words: string): Promise<AssistantStanding>
  /** All of what is to be remembered, in place of what was. */
  learn(lessons: readonly string[]): Promise<AssistantStanding>
  /** Whose details these words are. Only what they say; the rest is absent. */
  contact(words: string, signal: AbortSignal): Promise<Contact>
  log(action: AssistantAction): Promise<void>
  latest(): Promise<readonly LoggedAction[]>
}
