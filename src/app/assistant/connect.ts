/**
 * How the assistant stands, known at once from last time and asked again
 * behind the screen. Its button is on Home even where it cannot answer, and
 * then says why (owner, 26 Dec 2026): something built and hidden is something
 * nobody knows to turn on. Only the owner's switch hides it.
 */
import { useEffect, useSyncExternalStore } from 'react'

import { inTime } from '../../web/inTime'
import { type Assistant, type AssistantAction, type AssistantStanding, NoAnswer } from '../../data/assistant'

const KEY = 'docflow.assistant'
const KEPT = 'docflow.assistantLog'
const ASK_AGAIN_MS = 5 * 60_000

export interface Known {
  readonly assistant: Assistant | null
  /** Its button: always, unless the business has switched it off. */
  readonly shown: boolean
  /** It can be talked to. Both are from last time until it has answered. */
  readonly usable: boolean
  /** Null until it has answered, or when it did not. */
  readonly standing: AssistantStanding | null
  /** Why it did not, in one word from whoever refused. */
  readonly why: string | null
  readonly asked: 'not yet' | 'asking' | 'answered' | 'unreachable'
}

const stored = (key: string): string | null => {
  try {
    return globalThis.localStorage?.getItem(key) ?? null
  } catch {
    return null
  }
}
const store = (key: string, value: string | null): void => {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key)
    else globalThis.localStorage?.setItem(key, value)
  } catch {
    // Private browsing: it is asked again next time.
  }
}

let known: Known = { assistant: null, shown: true, usable: false, standing: null, why: null, asked: 'not yet' }
let askedAt = 0
const watching = new Set<() => void>()
const change = (next: Partial<Known>): void => {
  known = { ...known, ...next }
  for (const tell of watching) tell()
}

export function connectAssistant(assistant: Assistant | null): void {
  if (known.assistant === assistant) return
  askedAt = 0
  const last = assistant === null ? null : stored(KEY)
  known = { assistant, shown: last !== 'off', usable: last === 'on', standing: null, why: null, asked: 'not yet' }
}

export function stands(standing: AssistantStanding): void {
  store(KEY, standing.on ? 'on' : 'off')
  change({ standing, usable: standing.on, shown: standing.on, why: null, asked: 'answered' })
}

/** Asked at most every few minutes, unless somebody is looking at the answer. */
export async function askStanding(now = false): Promise<void> {
  const { assistant } = known
  if (assistant === null || known.asked === 'asking' || (!now && Date.now() - askedAt < ASK_AGAIN_MS)) return
  askedAt = Date.now()
  change({ asked: 'asking' })
  try {
    stands(await inTime(assistant.standing(), 20_000))
  } catch (cause) {
    // No connection says nothing about whether there is one.
    change({ asked: 'unreachable', why: cause instanceof NoAnswer ? cause.reason : 'slow' })
  }
}

/** What is wanted every time, as last heard. */
export const toldNow = (): string => [known.standing?.told ?? '', ...(known.standing?.learned ?? [])].join('\n').trim()

/** Added to what it has learned already, or taken back out. False when there is nobody to keep it. */
export async function learn(change: (kept: readonly string[]) => readonly string[]): Promise<boolean> {
  const { assistant, standing } = known
  if (assistant === null || standing?.learned === undefined) return false
  stands(await inTime(assistant.learn(change(standing.learned)), 20_000))
  return true
}

const watch = (tell: () => void): (() => void) => {
  watching.add(tell)
  return () => watching.delete(tell)
}

export function useAssistant(now = false): Known {
  useEffect(() => void askStanding(now), [now])
  return useSyncExternalStore(watch, () => known)
}

// --- What it did -------------------------------------------------------------

interface KeptAction extends AssistantAction {
  readonly companyId: string
}
const kept = (): KeptAction[] => {
  try {
    return JSON.parse(stored(KEPT) ?? '[]') as KeptAction[]
  } catch {
    return []
  }
}
const keep = (rows: readonly KeptAction[]): void => store(KEPT, rows.length === 0 ? null : JSON.stringify(rows))

let sending = false
/** What could not be written down before is, before anything newer. */
export async function sendKept(companyId: string): Promise<void> {
  const { assistant } = known
  if (assistant === null || sending) return
  sending = true
  try {
    for (;;) {
      // Only this business's own: another account may have left some here.
      const next = kept().find((row) => row.companyId === companyId)
      if (next === undefined) return
      const { companyId: _mine, ...action } = next
      await assistant.log(action)
      const rows = kept()
      const at = rows.findIndex((row) => JSON.stringify(row) === JSON.stringify(next))
      keep(rows.filter((_row, index) => index !== at))
      // Storage that will not let go of it would have it written down for ever.
      if (kept().length >= rows.length) return
    }
  } catch (cause) {
    console.warn('Kept to be written down later:', cause)
  } finally {
    sending = false
  }
}

/** Written down on this device first, so that no lost connection loses one. */
export function logAction(companyId: string, action: AssistantAction): void {
  keep([...kept(), { ...action, companyId }])
  void sendKept(companyId)
}
