/**
 * Searching by what has gone out: "not delivered", "what's still owed to
 * Golden Sugar". The state is worked out from the waybills, never stored.
 */
import type { DeliveryState } from '../../domain/deliveries/ledger'

const OWED: readonly DeliveryState[] = ['not_delivered', 'partly_delivered']

/** Longest first, so "partly delivered" is not read as "delivered". */
const SAID: readonly (readonly [string, readonly DeliveryState[]])[] = [
  ['partially delivered', ['partly_delivered']],
  ['partly delivered', ['partly_delivered']],
  ['part delivered', ['partly_delivered']],
  ['awaiting delivery', OWED],
  ['waiting for delivery', OWED],
  ["haven't delivered", OWED],
  ['havent delivered', OWED],
  ["haven't i delivered", OWED],
  ['havent i delivered', OWED],
  ['have not delivered', OWED],
  ['not yet delivered', OWED],
  ['not delivered', OWED],
  ['undelivered', OWED],
  ['still to go', OWED],
  ['still to follow', OWED],
  ['still owed', OWED],
  ['goods owed', OWED],
  ['back orders', OWED],
  ['back-orders', OWED],
  ['back order', OWED],
  ['owed to', OWED],
  ['delivered', ['delivered']],
]
/** Words that only hold the question together. */
const IDLE = new Set(['what', "what's", 'whats', 'is', 'are', 'to', 'for', 'the', 'still', 'yet', 'i', 'we', 'have', 'show', 'me', 'all', 'everything', 'goods', 'items', 'orders', 'from', 'of', 'that'])

interface Asked {
  readonly states: readonly DeliveryState[]
  /** What is left to match: whose, or which goods. */
  readonly rest: readonly string[]
}

function parse(query: string): Asked | null {
  const said = query.toLocaleLowerCase().replaceAll('’', "'").replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim()
  // Owed to us is money, which is another question.
  if (/\bowed to (me|us)\b/.test(said)) return null
  for (const [phrase, states] of SAID) {
    const at = ` ${said} `.indexOf(` ${phrase} `)
    if (at < 0) continue
    const rest = `${said.slice(0, at)} ${said.slice(at + phrase.length)}`
    return { states, rest: rest.split(' ').filter((word) => word !== '' && !IDLE.has(word)) }
  }
  return null
}

/** One question is put to every record in turn; it is read once. */
let last: { readonly query: string; readonly asked: Asked | null } | undefined

export function askedOfDeliveries(query: string, state: DeliveryState, terms: readonly string[]): boolean {
  if (last?.query !== query) last = { query, asked: parse(query) }
  const { asked } = last
  return asked !== null && asked.states.includes(state) && asked.rest.every((word) => terms.some((term) => term.includes(word)))
}
