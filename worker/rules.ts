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
/** What was put right in the chat: this many sentences, and each this long. */
export const MOST_LEARNED = 20
export const MAX_LESSON = 200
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
  /** Asks the model once. `about` keeps one person on one machine, where what every question begins with is remembered. */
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
  /** What this person put right, or asked for every time. */
  readonly learned?: readonly string[]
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

/** Something to be weighed or worked out, and not only looked up or done. */
const WEIGHED = /\b(why|compare|explain|calculate|work (it |this |that )?out|average|profit|margin|difference|advi[cs]e|should (i|we)|better|best|recommend|plan|how come)\b/i

/** They are putting it right, and it is to be got right this time (owner, 31 Dec 2026). */
const PUT_RIGHT = /\b(wrong|incorrect|mistakes?|not what (i|we)|i (already )?(said|told|asked)|you (still|did ?n['’]?t|did not|keep|kept|forgot|missed|removed)|still (not|has|have|shows?|says?|there)|supposed to|instead of|(should|must) ?n['’]?t|(should|must) not)\b/i

/**
 * Whether it thinks first, which is most of the wait: only for something to be
 * weighed (owner, 29 Dec 2026: "too slow"), or when it is being put right. What it looks up is worked out by the
 * app, which checks every figure too. Once something was refused it does, and
 * where it could not answer without (`once`).
 */
export function thinks(messages: readonly Message[]): boolean {
  const blocks = (message: Message | undefined): readonly Block[] => (message === undefined ? [] : typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : message.content)
  if (blocks(messages.at(-1)).some((each) => each['type'] === 'tool_result' && each['is_error'] === true)) return true
  const turn = messages.filter((message) => message.role === 'user' && !blocks(message).some(({ type }) => type === 'tool_result')).at(-1)
  // What they typed comes last, after any files and notes.
  const said = String(blocks(turn).filter(({ type }) => type === 'text').at(-1)?.['text'] ?? '')
  return WEIGHED.test(said) || PUT_RIGHT.test(said)
}

/** As many times as it may look something up for one question. The browser stops after one more (`ROUNDS`). */
export const MOST_LOOKS = 11
const ENOUGH = '<note>That is all the looking up there is time for. Answer now, in words, from what you have found already. Say plainly what you could not find out. Ask for no more tools.</note>'
/** How often it has looked since a person last said something. */
export function looked(messages: readonly Message[]): number {
  const from = messages.map(({ role, content }) => role === 'user' && (typeof content === 'string' || !content.some(({ type }) => type === 'tool_result'))).lastIndexOf(true)
  return messages.slice(from + 1).filter(({ role }) => role === 'assistant').length
}

/** Who is asking, and the switch they are asking behind. */
export async function admitted(request: Request, deps: Deps): Promise<Person | { readonly ok: false; readonly reason: Why }> {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const person = token === '' ? null : await deps.personOf(token)
  return person === null ? no('signed_out') : person === 'no_account' ? no('no_account') : person
}

export const standing = async (deps: Deps, { company, owner, user }: Person, what: Switched): Promise<Standing> => ({
  ok: true, on: await deps.count.isOn(company, what), owner, spent: await deps.count.used(), limit: A_DAY,
  ...(what === 'assistant' ? { told: await deps.count.told(company), learned: lines(await deps.count.told(lessonsOf({ company, owner, user }))) } : {}),
})

/** The owner's are for the whole business; anybody else's are their own. Neither can be the name of a business. */
const lessonsOf = ({ company, owner, user }: Pick<Person, 'company' | 'owner' | 'user'>): string => (owner ? `learned:${company}` : `learned:${company}:${user}`)
const lines = (words: string): string[] => words.split('\n').filter((line) => line !== '')
const isLessons = (said: unknown): said is readonly string[] => Array.isArray(said) && said.length <= MOST_LEARNED && said.every((each) => typeof each === 'string' && each.length <= MAX_LESSON)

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
  const { on, messages, told, learned } = said as Record<string, unknown>
  if (typeof on === 'boolean') return turned(deps, person, 'assistant', on)
  if (typeof told === 'string') {
    if (!person.owner) return no('not_yours')
    if (told.length > MAX_TOLD) return no('too_long')
    await deps.count.tell(person.company, told.trim())
    return standing(deps, person, 'assistant')
  }
  if (learned !== undefined) {
    if (!isLessons(learned)) return no('too_long')
    // One to a line, so a line of them cannot be two.
    await deps.count.tell(lessonsOf(person), learned.map((each) => each.replace(/\s+/g, ' ').trim()).filter((each) => each !== '').join('\n'))
    return standing(deps, person, 'assistant')
  }
  if (!isConversation(messages)) return no('failed')
  const [isOn, mine, theirs, own] = await Promise.all([
    deps.count.isOn(person.company, 'assistant'),
    deps.count.told(person.company),
    deps.count.told(`learned:${person.company}`),
    person.owner ? '' : deps.count.told(lessonsOf(person)),
  ])
  if (!isOn) return no('off')

  // The last turn there is: it answers with what it has, and nobody is told "too many steps" (owner, 2 Jan 2027).
  const isLast = looked(messages) >= MOST_LOOKS
  const wordsOnly = (answer: ReturnType<typeof heard>): ReturnType<typeof heard> => {
    if (!isLast || answer === null) return answer
    const content = answer.content.filter(({ type }) => type === 'text')
    return content.length === 0 ? null : { content, more: false }
  }
  const system = instructed(mine, [...lines(theirs), ...lines(own)])
  /** Where there was no whole answer, once more the other way: thinking can run away with it, and so can haste. */
  const once = (thinking: boolean, hears?: Tell) =>
    counted(
      deps,
      person,
      {
        messages: [{ role: 'system', content: system }, ...spoken(messages), ...(isLast ? [{ role: 'user', content: ENOUGH }] : [])],
        tools: offered(OFFERED),
        tool_choice: isLast ? 'none' : 'auto',
        max_completion_tokens: MAX_ANSWER_TOKENS + (thinking ? MAX_THINKING_TOKENS : 0),
        temperature: 0,
        chat_template_kwargs: { enable_thinking: thinking },
      },
      // The instructions are most of what it reads: a new chat finds them read already.
      person.user,
      undefined,
      hears,
    )
  const first = thinks(messages)
  let asked = await once(first, tell)
  if ('ok' in asked) return asked
  let answer = wordsOnly(heard(asked.answered, deps.id))
  if (answer === null) {
    // And not as it is written, in case that is what went wrong.
    asked = await once(!first)
    if ('ok' in asked) return asked
    answer = wordsOnly(heard(asked.answered, deps.id))
  }
  if (answer === null) return no(asked.answered.choices?.[0]?.finish_reason === 'length' ? 'cut_short' : 'failed')
  return { ok: true, ...answer, spent: asked.spent, limit: A_DAY }
}
