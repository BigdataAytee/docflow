/**
 * What `assistant` decides, apart from where it runs, so the app's own tests
 * drive all of it with a pretend model and a pretend database.
 *
 * The browser sends the conversation. Everything that costs money or says what
 * the assistant is (the model, the instructions, the tools, how long an answer
 * may be) is said here, and a browser that sends its own is not listened to.
 */
import { PROMPT } from './prompt.ts'
import { TOOLS } from './tools.ts'

/** In US dollars a month, for everybody together, when nobody has said. */
export const USUAL_LIMIT = 10
/** The longest answer: a quotation of sixty lines is well inside it. */
export const MAX_ANSWER_TOKENS = 8_000
/** A long afternoon's conversation, with files in it. */
export const MAX_BYTES = 400_000
/** An answer another model gave is paid for at that model's price, which may be more. */
const ANOTHER_MODEL = 1.5

export type Why = 'signed_out' | 'no_key' | 'off' | 'spent' | 'too_often' | 'too_long' | 'refused' | 'cut_short' | 'not_yours' | 'failed'

/** Dollars for a million tokens, which is millionths of a dollar for each. */
export interface Prices {
  readonly read: number
  readonly written: number
  readonly kept: number
  readonly reread: number
}

export interface Block {
  readonly type: string
  readonly [key: string]: unknown
}
export interface Message {
  readonly role: 'user' | 'assistant'
  readonly content: string | readonly Block[]
}

interface Used {
  readonly type?: string
  readonly input_tokens?: number | null
  readonly output_tokens?: number | null
  readonly cache_creation_input_tokens?: number | null
  readonly cache_read_input_tokens?: number | null
}
export interface Answered {
  readonly stop_reason: string | null
  readonly content: readonly Block[]
  readonly usage: Used & { readonly iterations?: readonly Used[] | null }
}

export interface Person {
  readonly user: string
  readonly company: string
  readonly owner: boolean
}

export interface Deps {
  /** Who holds this token, when they belong to a business. The anon key does not. */
  readonly personOf: (token: string) => Promise<Person | null>
  /** Of the key, the model and its prices, what is not set: any, and there is no assistant. */
  readonly missing: readonly string[]
  readonly model: string
  readonly prices: Prices
  /** Millionths of a dollar a month. */
  readonly limit: number
  readonly take: (company: string, most: number) => Promise<string | null>
  readonly settle: (company: string, month: string, taken: number, cost: number) => Promise<void>
  readonly spent: (company: string) => Promise<number>
  readonly isOn: (company: string) => Promise<boolean>
  readonly turn: (person: Person, on: boolean) => Promise<void>
  readonly tooOften: (user: string) => Promise<boolean>
  /** Asks the model once. `refused` is a no that is not charged for. */
  readonly ask: (request: unknown) => Promise<Answered | 'refused'>
}

export type Reply =
  | { readonly ok: true; readonly ready: boolean; readonly missing?: readonly string[]; readonly on: boolean; readonly owner: boolean; readonly spent: number; readonly limit: number }
  | { readonly ok: true; readonly content: readonly Block[]; readonly more: boolean; readonly spent: number; readonly limit: number }
  | { readonly ok: false; readonly reason: Why }

/** "4,20,5,0.2": read, written, kept for next time, read from what was kept. */
export function pricesFrom(said: string | undefined): Prices | null {
  const parts = (said ?? '').split(',').map((part) => (part.trim() === '' ? NaN : Number(part)))
  const [read, written, kept, reread] = parts
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null
  return { read, written, kept, reread } as Prices
}

export function costOf(usage: Answered['usage'], prices: Prices): number {
  const each = usage.iterations !== undefined && usage.iterations !== null && usage.iterations.length > 0 ? usage.iterations : [usage]
  return each.reduce((sum, used) => {
    const cost =
      (used.input_tokens ?? 0) * prices.read +
      (used.output_tokens ?? 0) * prices.written +
      (used.cache_creation_input_tokens ?? 0) * prices.kept +
      (used.cache_read_input_tokens ?? 0) * prices.reread
    return sum + Math.ceil(cost * (used.type === 'fallback_message' ? ANOTHER_MODEL : 1))
  }, 0)
}

const bytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

/**
 * The most a question could cost. No token is less than a byte, so this is
 * never too little; with a second model able to answer it, that is counted too.
 */
export function mostItCouldCost(messages: readonly Message[], prices: Prices): number {
  const sent = bytes(PROMPT) + bytes(TOOLS) + bytes(messages)
  const once = sent * Math.max(prices.read, prices.kept) + MAX_ANSWER_TOKENS * prices.written
  return Math.ceil(once * (1 + ANOTHER_MODEL))
}

/** Words only. A picture or a web address would be paid for and not counted above. */
const FROM_US = new Set(['text', 'tool_result'])
const FROM_IT = new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'fallback'])
const onlyWords = (content: unknown): boolean =>
  typeof content === 'string' || (Array.isArray(content) && content.every((part: Block) => part.type === 'text' && typeof part['text'] === 'string'))

export function isConversation(said: unknown): said is readonly Message[] {
  if (!Array.isArray(said) || said.length === 0) return false
  const good = said.every((message: Message) => {
    if (message === null || typeof message !== 'object') return false
    if (message.role !== 'user' && message.role !== 'assistant') return false
    if (typeof message.content === 'string') return true
    const allowed = message.role === 'user' ? FROM_US : FROM_IT
    return (
      Array.isArray(message.content) &&
      message.content.length > 0 &&
      message.content.every((block) => block !== null && typeof block === 'object' && allowed.has(block.type) && (block.type !== 'tool_result' || onlyWords(block['content'])))
    )
  })
  return good && (said[0] as Message).role === 'user' && (said.at(-1) as Message).role === 'user'
}

/** GET says how it stands. POST asks it something, or switches it on or off. */
export async function answer(request: Request, deps: Deps): Promise<Reply> {
  const no = (reason: Why): Reply => ({ ok: false, reason })
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const person = token === '' ? null : await deps.personOf(token)
  if (person === null) return no('signed_out')
  const { company } = person
  const { missing, limit, prices } = deps
  const ready = missing.length === 0

  if (request.method === 'GET') {
    return { ok: true, ready, ...(person.owner && !ready ? { missing } : {}), on: await deps.isOn(company), owner: person.owner, spent: await deps.spent(company), limit }
  }

  if (Number(request.headers.get('content-length') ?? '0') > MAX_BYTES) return no('too_long')
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BYTES) return no('too_long')
  let said: { readonly messages?: unknown; readonly on?: unknown }
  try {
    said = (JSON.parse(text) ?? {}) as typeof said
  } catch {
    return no('failed')
  }

  if (typeof said.on === 'boolean') {
    if (!person.owner) return no('not_yours')
    await deps.turn(person, said.on)
    return { ok: true, ready, on: said.on, owner: true, spent: await deps.spent(company), limit }
  }

  if (!ready) return no('no_key')
  if (!isConversation(said.messages)) return no('failed')
  if (!(await deps.isOn(company))) return no('off')
  if (await deps.tooOften(person.user)) return no('too_often')

  const most = mostItCouldCost(said.messages, prices)
  const month = await deps.take(company, most)
  if (month === null) return no('spent')

  // One that never answers may have been charged for, so it stays counted.
  const answered = await deps.ask({
    model: deps.model,
    max_tokens: MAX_ANSWER_TOKENS,
    output_config: { effort: 'medium' },
    system: PROMPT,
    tools: TOOLS,
    tool_choice: { type: 'auto' },
    cache_control: { type: 'ephemeral' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: said.messages,
  })
  await deps.settle(company, month, most, answered === 'refused' ? 0 : costOf(answered.usage, prices))
  if (answered === 'refused') return no('failed')

  // Half an answer can hold half a tool call, which must never run.
  if (answered.stop_reason === 'refusal') return no('refused')
  if (answered.stop_reason === 'max_tokens') return no('cut_short')
  if (answered.stop_reason !== 'tool_use' && answered.stop_reason !== 'end_turn') return no('failed')
  return { ok: true, content: answered.content, more: answered.stop_reason === 'tool_use', spent: await deps.spent(company), limit }
}
