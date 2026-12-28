/**
 * What the Worker decides, apart from where it runs, so the app's own tests
 * drive all of it with a pretend model and a real count.
 *
 * The browser sends the conversation, or a picture. Everything that costs, or
 * says what the assistant is (the model, the instructions, the tools, how long
 * an answer may be), is said here, and a browser that sends its own is not
 * listened to.
 */
import { A_DAY, type Counter, type Switched } from './counter.ts'
import { type Answered, type Block, MODEL, type Message, costOf, heard, mostFor, offered, spoken } from './model.ts'
import type { Tell } from './live.ts'
import { instructed } from './prompt.ts'
import { OFFERED } from './tools.ts'

/** The longest answer: a quotation of forty lines is inside it. */
export const MAX_ANSWER_TOKENS = 6_000
/** And what it may think before it. */
export const MAX_THINKING_TOKENS = 6_000
/** A page of standing instructions. */
export const MAX_TOLD = 2_000
/** A long conversation with files in it. */
export const MAX_BYTES = 300_000

export type Why = 'signed_out' | 'no_account' | 'off' | 'spent' | 'too_often' | 'too_long' | 'cut_short' | 'not_yours' | 'busy' | 'failed'

export interface Person {
  readonly user: string
  readonly company: string
  readonly owner: boolean
  /** Only Cloudflare's own limit, and none of ours (owner, 28 Dec 2026). */
  readonly unlimited?: boolean
}
/** The count is one object for everybody, somewhere else: every call to it is waited for. */
export type Counting = { readonly [K in 'used' | 'take' | 'settle' | 'emptied' | 'isOn' | 'turn' | 'told' | 'tell']: (...given: Parameters<Counter[K]>) => Promise<Awaited<ReturnType<Counter[K]>>> }

export interface Deps {
  /** Who holds this token, when they belong to a business. 'no_account' when this copy has no accounts. */
  readonly personOf: (token: string) => Promise<Person | null | 'no_account'>
  readonly count: Counting
  /** Asks the model once. `about` keeps one conversation on one machine, where its start is remembered. */
  readonly ask: (model: string, request: object, about: string, tell?: Tell) => Promise<Answered>
  readonly id: () => string
}

export interface Standing {
  readonly ok: true
  readonly on: boolean
  readonly owner: boolean
  readonly spent: number
  readonly limit: number
  /** What the owner wants done every time. */
  readonly told?: string
}
export type Reply =
  | Standing
  | { readonly ok: true; readonly content: readonly Block[]; readonly more: boolean; readonly spent: number; readonly limit: number }
  | { readonly ok: false; readonly reason: Why }

export const no = (reason: Why): { readonly ok: false; readonly reason: Why } => ({ ok: false, reason })

const onlyWords = (content: unknown): boolean =>
  typeof content === 'string' || (Array.isArray(content) && content.every((part: Block) => part?.type === 'text' && typeof part['text'] === 'string'))

export function isConversation(said: unknown): said is readonly Message[] {
  if (!Array.isArray(said) || said.length === 0) return false
  const good = said.every((message: Message | null) => {
    if (message === null || typeof message !== 'object') return false
    if (message.role !== 'user' && message.role !== 'assistant') return false
    if (typeof message.content === 'string') return true
    const mine = message.role === 'user' ? 'tool_result' : 'tool_use'
    return (
      Array.isArray(message.content) &&
      message.content.length > 0 &&
      message.content.every((block: Block | null) =>
        block?.type === 'text' ? typeof block['text'] === 'string' : block?.type === mine && (mine === 'tool_use' || onlyWords(block['content'])),
      )
    )
  })
  return good && (said[0] as Message).role === 'user' && (said.at(-1) as Message).role === 'user'
}

/** Asked to make or change a document: a thing to do, and nothing to puzzle over. */
const MAKING =
  /\b(make|create|prepare|generate|draft|write|raise|issue|do|need|want|give|send|convert|turn|change|edit|add|remove|put|take off|quote)\b[\s\S]{0,200}\b(invoice|quotation|quote|receipt|way ?bill|delivery note|pro-?forma|bill|document|price|address|line|item|terms)s?\b|\bquote (this|it|them|now|for)\b/i
const ASKING = /^\W*(who|what|which|when|where|why|how|is|are|did|does|do (we|i|you)|has|have|show|find|list|compare)\b/i
const MADE = /^(create|change|add|apply|set|make|link)_/

/**
 * Whether it thinks first, which is most of the wait. Not to put on paper what
 * it was just told, nor to say what it has made: the app checks every figure
 * itself. Once something was refused it does, and for any question.
 */
export function thinks(messages: readonly Message[]): boolean {
  const blocks = (message: Message | undefined): readonly Block[] => (message === undefined ? [] : typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : message.content)
  const results = blocks(messages.at(-1)).filter(({ type }) => type === 'tool_result')
  if (results.some((each) => each['is_error'] === true)) return true
  const calls = blocks(messages.at(-2)).filter(({ type }) => type === 'tool_use')
  if (results.length > 0 && calls.length > 0 && calls.every(({ name }) => MADE.test(String(name)))) return false
  const turn = messages.filter((message) => message.role === 'user' && !blocks(message).some(({ type }) => type === 'tool_result')).at(-1)
  // What they typed comes last, after any files and notes.
  const said = String(blocks(turn).filter(({ type }) => type === 'text').at(-1)?.['text'] ?? '')
  return ASKING.test(said) || !MAKING.test(said)
}

/** Who is asking, and the switch they are asking behind. */
export async function admitted(request: Request, deps: Deps): Promise<Person | { readonly ok: false; readonly reason: Why }> {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const person = token === '' ? null : await deps.personOf(token)
  return person === null ? no('signed_out') : person === 'no_account' ? no('no_account') : person
}

export const standing = async (deps: Deps, { company, owner }: Person, what: Switched): Promise<Standing> => ({
  ok: true, on: await deps.count.isOn(company, what), owner, spent: await deps.count.used(), limit: A_DAY,
  ...(what === 'assistant' ? { told: await deps.count.told(company) } : {}),
})

/** The body, when it is JSON and not too much of it. */
export async function bodyOf(request: Request, most: number): Promise<Record<string, unknown> | { readonly ok: false; readonly reason: Why }> {
  if (Number(request.headers.get('content-length') ?? '0') > most) return no('too_long')
  const text = await request.text()
  if (text.length > most) return no('too_long')
  try {
    const said = JSON.parse(text) as unknown
    return said !== null && typeof said === 'object' && !Array.isArray(said) ? (said as Record<string, unknown>) : no('failed')
  } catch {
    return no('failed')
  }
}

/** The owner's switch, for the whole business. */
export async function turned(deps: Deps, person: Person, what: Switched, on: boolean): Promise<Reply> {
  if (!person.owner) return no('not_yours')
  await deps.count.turn(person.company, what, on)
  return standing(deps, person, what)
}

/** One question, counted before it is asked and put right after. */
export async function counted(deps: Deps, person: Person, request: Readonly<Record<string, unknown>> & { readonly max_completion_tokens: number }, about: string, bytes: object = request, tell?: Tell): Promise<{ readonly answered: Answered; readonly spent: number } | { readonly ok: false; readonly reason: Why }> {
  const most = mostFor(bytes, request.max_completion_tokens)
  const day = await deps.count.take(person.user, most, person.unlimited === true)
  if (day === 'too_often' || day === 'spent') return no(day)
  try {
    const answered = await deps.ask(MODEL, request, about, tell)
    return { answered, spent: await deps.count.settle(day, most, costOf(answered, most, bytes)) }
  } catch (cause) {
    // Refused is not charged for. What was asked is never written down here.
    const said = `${(cause as { code?: unknown } | null)?.code ?? ''} ${cause instanceof Error ? cause.message : String(cause)}`
    console.warn('The model did not answer:', said.slice(0, 200))
    if (/\b3036\b|daily free allocation/i.test(said)) {
      await deps.count.emptied()
      return no('spent')
    }
    await deps.count.settle(day, most, 0)
    return no(/\b3040\b|capacity/i.test(said) ? 'busy' : 'failed')
  }
}

/** GET says how it stands. POST asks it something, or switches it on or off. `tell` hears the answer as it is written. */
export async function assistant(request: Request, deps: Deps, tell?: Tell): Promise<Reply> {
  const person = await admitted(request, deps)
  if ('ok' in person) return person
  if (request.method === 'GET') return standing(deps, person, 'assistant')
  const said = await bodyOf(request, MAX_BYTES)
  if ('ok' in said && said['ok'] === false) return said as { ok: false; reason: Why }
  const { on, messages, about, told } = said as Record<string, unknown>
  if (typeof on === 'boolean') return turned(deps, person, 'assistant', on)
  if (typeof told === 'string') {
    if (!person.owner) return no('not_yours')
    if (told.length > MAX_TOLD) return no('too_long')
    await deps.count.tell(person.company, told.trim())
    return standing(deps, person, 'assistant')
  }
  if (!isConversation(messages)) return no('failed')
  if (!(await deps.count.isOn(person.company, 'assistant'))) return no('off')

  const system = instructed(await deps.count.told(person.company))
  /** Where there was no whole answer, once more the other way: thinking can run away with it, and so can haste. */
  const once = (thinking: boolean, hears?: Tell) =>
    counted(
      deps,
      person,
      {
        messages: [{ role: 'system', content: system }, ...spoken(messages)],
        tools: offered(OFFERED),
        tool_choice: 'auto',
        max_completion_tokens: MAX_ANSWER_TOKENS + (thinking ? MAX_THINKING_TOKENS : 0),
        temperature: 0,
        chat_template_kwargs: { enable_thinking: thinking },
      },
      `${person.user}:${typeof about === 'string' ? about.slice(0, 60) : ''}`,
      undefined,
      hears,
    )
  const first = thinks(messages)
  let asked = await once(first, tell)
  if ('ok' in asked) return asked
  let answer = heard(asked.answered, deps.id)
  if (answer === null) {
    // And not as it is written, in case that is what went wrong.
    asked = await once(!first)
    if ('ok' in asked) return asked
    answer = heard(asked.answered, deps.id)
  }
  if (answer === null) return no(asked.answered.choices?.[0]?.finish_reason === 'length' ? 'cut_short' : 'failed')
  return { ok: true, ...answer, spent: asked.spent, limit: A_DAY }
}
