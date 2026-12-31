/**
 * WHAT A CONVERSATION IS ABOUT, kept by the app (owner, 28 Dec 2026).
 *
 * Every document, request or contact talked of is a thread of its own, with
 * what it is and what was done on it. With each question the assistant is told
 * which was worked on last, which are set aside, what is wanted every time and
 * what has been answered already. So somebody can go off on something else and
 * come back, and "that one" is what was just talked of.
 *
 * Worked out here from what really happened, never from what the model says it
 * did. It asks the model nothing, and costs only its own few words.
 */

/** What a thread is now, as the records and the cards have it. */
export interface What {
  readonly line: string
  /** Its number and whose it is. */
  readonly names: readonly string[]
  /** Whatever else somebody may call it by: its type, what is on it. */
  readonly words: string
  /** A document shown and not saved. It is never left out of what is told. */
  readonly waiting?: boolean
}
/** Null when it is gone. */
export type Describe = (refs: readonly string[]) => What | null

export interface Touch {
  /** The threads it belongs to by these. */
  readonly on: readonly string[]
  /** Or by these, while nothing has been made from them yet: one enquiry may end in two documents. */
  readonly from?: readonly string[]
  /** What it goes by from here. */
  readonly now?: string
  readonly did?: string
  /** It is a document by now. */
  readonly made?: boolean
}
interface Thread {
  readonly id: string
  /** The newest is what it is now. */
  readonly refs: readonly string[]
  readonly did?: string
  readonly made: boolean
  /** The question it was last talked of in. */
  readonly at: number
}
interface Turn {
  readonly said: string
  readonly did: readonly string[]
  /** What it asked at the end of its answer. */
  readonly asked?: string
}
/** What was put on one document and may be wanted on the next. */
export interface Usual {
  readonly template?: string
  readonly delivery_time?: string
  readonly availability?: string
  readonly vat_note?: string
  readonly valid_days?: number
}
const USUAL = ['template', 'delivery_time', 'availability', 'vat_note', 'valid_days'] as const

/** The last of these go as they were said (`trim.ts`). */
export const WHOLE = 3
const MOST_ASIDE = 6
const MOST_EARLIER = 8
const MOST_ANSWERED = 5
const MOST_STANDING = 5

const cut = (text: string, most: number): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most).trimEnd()}…` : line
}
/** The question an answer ends on. */
const questionIn = (answer: string): string | undefined => /([^.?!\n]{3,}\?)[\s*_)"”]*$/.exec(answer.trim())?.[1]?.replace(/\*\*/g, '').trim()

/** "Back to that quotation", "the other one". */
const BACK = /\b(back to|return(ing)? to|(go(ing)?|come|coming) back|where (were|was) (we|i)|(the |that )?(other|previous|earlier|first) (one|quotation|quote|invoice|receipt|way ?bill|request))\b/i
/** Wanted from here on, and not only on this one. */
export const STANDING = /\b(always|every ?time|each time|from now on|from today|going forward|my usual|as usual|standing|(on|for) every (new )?(document|quotation|quote|invoice))\b/i
const wordsIn = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((word) => word.replace(/^quotes?$/, 'quotation').replace(/(?<=\p{L}{3})s$/u, ''))
/** Words that say to go back, and nothing about where. */
const NOTHING_MUCH = new Set(wordsIn('back that this the one now let lets return returning going come coming where were was anyway okay with and for please other previous earlier first about what can you doing talking working before thing stuff said were just'))

/** What people say of a business, which is seldom what is after it: "Flour Mills" is Flour Mills Plc. */
const calledBy = (name: string): string => wordsIn(name.replace(/(\s+(plc|ltd|limited|llc|inc|nig(eria)?|company|co|enterprises?|ventures|(and|&) sons)\.?)+$/i, '')).join(' ')

export interface ThreadsKept {
  readonly threads: readonly Thread[]
  readonly turns: readonly Turn[]
  readonly usual: Usual
  readonly markups: readonly number[]
  readonly standing: readonly string[]
  readonly always: readonly string[]
  readonly count: number
  readonly last: string | null
}

export class Threads {
  private threads: Thread[] = []
  private turns: Turn[] = []
  private usual: Usual = {}
  /** The last two that differ: which of them "the markup" is can be asked. */
  private markups: number[] = []
  private standing: string[] = []
  /** Asked for every time, so put on without being asked again. */
  private readonly always = new Set<string>()
  private count = 0
  private last: string | null = null
  /** Made since they last said anything. */
  private fresh = new Set<string>()
  private together: readonly string[] = []
  /** They asked to go back, and it could be any of these. */
  private either: readonly string[] = []

  /** All of it, to be put away with the conversation. */
  kept(): ThreadsKept {
    const { threads, turns, usual, markups, standing, count, last } = this
    return { threads, turns, usual, markups, standing, always: [...this.always], count, last }
  }
  static from({ threads, turns, usual, markups, standing, always, count, last }: ThreadsKept): Threads {
    const made = new Threads()
    Object.assign(made, { threads: [...threads], turns: [...turns], usual, markups: [...markups], standing: [...standing], count, last })
    for (const each of always) made.always.add(each)
    return made
  }
  /** Whose it is and its number, of the last thing worked on. */
  about(describe: Describe): string | undefined {
    for (const { refs } of this.newest()) {
      const names = describe(refs)?.names ?? []
      if (names.length > 0) return [...new Set(names)].slice(0, 3).join(' · ')
    }
    return undefined
  }

  private newest = (): Thread[] => [...this.threads].sort((a, b) => b.at - a.at)

  /** They have said something: a new question, and perhaps back to one before. */
  said(text: string, describe: Describe): void {
    this.turns.push({ said: text, did: [] })
    this.either = []
    this.together = [...this.fresh]
    this.fresh = new Set()
    if (STANDING.test(text)) this.toldAlways([cut(text, 200)])
    if (BACK.test(text)) return this.goBack(text, describe)
    // Named outright, by its number or whose it is, when only one can be meant.
    const has = ` ${wordsIn(text).join(' ')} `
    const named = this.threads.filter((thread) => describe(thread.refs)?.names.some((name) => calledBy(name).length > 3 && has.includes(` ${calledBy(name)} `)))
    if (named.length === 1 && named[0] !== undefined) this.turnTo(named[0])
  }

  /** For every time. A message that says so and the sentence in it that does are one thing. */
  toldAlways(said: readonly string[]): void {
    this.standing = [...this.standing.filter((each) => !said.some((one) => each.includes(one) || one.includes(each))), ...said].slice(-MOST_STANDING)
  }
  notAlways(said: readonly string[]): void {
    this.standing = this.standing.filter((each) => !said.includes(each))
  }

  private goBack(text: string, describe: Describe): void {
    const wanted = wordsIn(text).filter((word) => !NOTHING_MUCH.has(word))
    // Just now, so it is not what anybody goes back to while something else fits.
    const isNow = ({ id, at }: Thread): boolean => id === this.last && at >= this.turns.length - 1
    const scored = this.newest().flatMap((thread) => {
      const what = describe(thread.refs)
      if (what === null) return []
      const has = new Set(wordsIn([what.words, ...what.names].join(' ')))
      return [{ thread, score: wanted.filter((word) => has.has(word)).length }]
    })
    const best = Math.max(0, ...scored.map(({ score }) => score))
    // It is told what there is, and can see for itself that none of it is that.
    if (best === 0 && wanted.length > 0) return
    const fit = scored.filter(({ score }) => score === best).map(({ thread }) => thread)
    const others = fit.filter((thread) => !isNow(thread))
    const [first] = others.length > 0 ? others : fit
    if (first === undefined) return
    if (best > 0 && others.length > 1 && first.id !== this.last) this.either = others.map(({ id }) => id)
    this.turnTo(first)
  }
  private turnTo(thread: Thread): void {
    this.last = thread.id
    this.put({ ...thread, at: this.turns.length })
  }
  private put(thread: Thread): void {
    this.threads = this.threads.some(({ id }) => id === thread.id) ? this.threads.map((each) => (each.id === thread.id ? thread : each)) : [...this.threads, thread]
  }

  /** Something was really done, or looked at. */
  touched({ on, from = [], now, did, made = false }: Touch): void {
    const held =
      this.newest().find(({ refs }) => on.some((ref) => refs.includes(ref))) ??
      this.newest().find(({ refs, made: isMade }) => !isMade && from.some((ref) => refs.includes(ref)))
    if (held === undefined && now === undefined) return
    const thread: Thread = held ?? { id: `T${(this.count += 1)}`, refs: from, made: false, at: 0 }
    // Looking again at what it was made from does not make it that again.
    const refs = [...thread.refs, ...(now === undefined || (thread.made && !made) ? [] : [now])]
    this.put({
      ...thread,
      // The newest last, and each once.
      refs: refs.filter((ref, at) => refs.lastIndexOf(ref) === at),
      made: thread.made || made,
      ...(did === undefined ? {} : { did }),
      at: this.turns.length,
    })
    this.last = thread.id
    if (did === undefined) return
    if (made) this.fresh.add(thread.id)
    const turn = this.turns.at(-1)
    if (turn !== undefined) this.turns = [...this.turns.slice(0, -1), { ...turn, did: [...turn.did, did] }]
  }
  /** Its answer is whole. */
  answered(text: string): void {
    const turn = this.turns.at(-1)
    const asked = questionIn(text)
    if (turn !== undefined && asked !== undefined) this.turns = [...this.turns.slice(0, -1), { ...turn, asked }]
  }

  /** What was really put on a document. */
  used(input: Readonly<Record<string, unknown>>): void {
    const isStanding = STANDING.test(this.turns.at(-1)?.said ?? '')
    for (const name of USUAL) {
      const value = input[name]
      if (value === undefined || value === '') continue
      this.usual = { ...this.usual, [name]: value }
      if (isStanding) this.always.add(name)
    }
    const { markup_percent: markup } = input
    if (typeof markup !== 'number') return
    this.markups = markup === 0 ? [] : [...this.markups.filter((each) => each !== markup), markup].slice(-2)
  }
  /** What they asked for every time, for a new document that says nothing of it. A markup is money, and is never put on unasked. */
  wantedOn(type: unknown): Usual {
    return Object.fromEntries(Object.entries(this.usual).filter(([name]) => this.always.has(name) && (name === 'template' || type === 'quotation')))
  }

  /** The whole of it in few words, for the question just asked. Empty while there is nothing to say. */
  state(describe: Describe): string {
    // The first thing said, about what came with it: it is all there.
    if (this.turns.length < 2 && !this.threads.some(({ made }) => made)) return ''
    const lines: string[] = []
    const all = this.newest().flatMap((thread) => {
      const what = describe(thread.refs)
      return what === null ? [] : [{ id: thread.id, waiting: what.waiting === true, line: `${thread.id}: ${what.line}${thread.did === undefined ? '' : `. Last: ${thread.did}`}` }]
    })
    const names = (ids: readonly string[]): readonly string[] => ids.filter((id) => all.some((each) => each.id === id))
    const now = all.find(({ id }) => id === this.last)
    if (now !== undefined) lines.push(`Worked on last, so "it" and "that one" unless they have just spoken of something else: ${now.line}`)
    const page = this.newest().find(({ id, made }) => made && names([id]).length > 0)
    if (now !== undefined && page !== undefined && page.id !== now.id && this.threads.some(({ id, made }) => id === now.id && !made)) lines.push(`The last document is ${page.id}: a price, a markup or a change is about that.`)
    const [either, together] = [names(this.either), names(this.together)]
    if (either.length > 1) lines.push(`They may mean any of ${either.join(', ')}. If their words do not settle it, ask which, naming them.`)
    else if (together.length > 1) lines.push(`${together.join(', ')} were made together. If "that one" could be any of them, ask which.`)
    const aside = all.filter(({ id }) => id !== now?.id)
    // One nobody has saved is never forgotten, however long ago it was.
    const told = aside.filter(({ waiting }, at) => waiting || at < MOST_ASIDE)
    if (told.length > 0) lines.push('Set aside, nothing lost:', ...told.map(({ line }) => line))

    if (this.standing.length > 0) lines.push('They said, for every time (the newest wins):', ...this.standing.map((each) => `"${each}"`))
    const usual = Object.entries(this.usual).map(([name, value]) => `${name} ${value}`)
    if (usual.length > 0) lines.push(`Used before in this conversation: ${usual.join('; ')}.`)
    if (this.markups.length === 1) lines.push(`Markup used before: ${this.markups[0]}%. It is for prices out of the records or a file, never for one they have just told you.`)
    if (this.markups.length > 1) lines.push(`Two markups used before: ${this.markups.map((each) => `${each}%`).join(' and ')}. If they want "the markup" and do not say which, ask.`)

    // The last few are there as they were said.
    const before = Math.max(0, this.turns.length - WHOLE)
    const answered = this.turns.slice(0, before).flatMap(({ asked }, at) => (asked === undefined ? [] : [`${cut(asked, 120)} → "${cut(this.turns[at + 1]?.said ?? '', 100)}"`]))
    if (answered.length > 0) lines.push('Asked and answered, so not asked again:', ...answered.slice(-MOST_ANSWERED))
    const earlier = this.turns.slice(0, before).slice(-MOST_EARLIER).map(({ said, did }) => `"${cut(said, 110)}"${did.length === 0 ? '' : ` → ${cut(did.join('; '), 120)}`}`)
    if (earlier.length > 0) lines.push('Said before, oldest first:', ...earlier)
    return lines.join('\n')
  }
}
