/**
 * The model, and how it is spoken to. Cloudflare's own, over a binding: there
 * is no key here or anywhere, and nothing asked of it is kept or learned from.
 *
 * ONE MODEL for reading pictures and for working the tools. Why this one, and
 * what it costs beside the others: `docs/deploy/assistant.md`.
 */
import { A_DAY } from './counter.ts'
import { unwritten } from './written.ts'
import type { Schema, Tool } from './tools.ts'

export const MODEL = '@cf/google/gemma-4-26b-a4b-it'
/** Neurons for a million tokens in, and out. */
const READ = 9_091
const WRITTEN = 27_273

export interface Block {
  readonly type: string
  readonly [key: string]: unknown
}
/** The conversation as the browser holds it. */
export interface Message {
  readonly role: 'user' | 'assistant'
  readonly content: string | readonly Block[]
}

export interface Usage {
  readonly prompt_tokens?: number
  readonly completion_tokens?: number
}
export interface Answered {
  readonly choices?: readonly {
    readonly finish_reason?: string | null
    readonly message?: {
      readonly content?: string | null
      readonly tool_calls?: readonly { readonly id?: string; readonly function?: { readonly name?: string; readonly arguments?: unknown } }[] | null
    }
  }[]
  readonly usage?: Usage
  /** Letters it wrote, where it was heard as it wrote them. */
  readonly wrote?: number
}

export const neurons = (read: number, written: number): number => Math.ceil((read * READ + written * WRITTEN) / 1_000_000)
/** One that does not say what it used is taken to have used all it could, or as much as was heard of it. */
export const costOf = ({ usage, wrote }: Pick<Answered, 'usage' | 'wrote'>, most: number, asked: unknown = ''): number =>
  usage?.prompt_tokens !== undefined && usage.completion_tokens !== undefined
    ? neurons(usage.prompt_tokens, usage.completion_tokens)
    : wrote === undefined
      ? most
      : Math.min(most, mostFor(asked, wrote / 3))

/** The most a question could cost: no word is less than three letters to a token here. */
export const mostFor = (request: unknown, answerTokens: number): number =>
  Math.min(A_DAY, neurons(new TextEncoder().encode(JSON.stringify(request)).length / 3, answerTokens))

const wordsIn = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.map((each: Block) => String(each['text'] ?? '')).join('\n') : ''

/** Its messages, in the shape the model takes them. */
export function spoken(messages: readonly Message[]): object[] {
  return messages.flatMap(({ role, content }): object[] => {
    if (typeof content === 'string') return [{ role, content }]
    const text = content.filter(({ type }) => type === 'text').map((block) => String(block['text'])).join('\n\n')
    if (role === 'assistant') {
      const calls = content.filter(({ type }) => type === 'tool_use')
      return [
        {
          role,
          content: text,
          ...(calls.length === 0
            ? {}
            : { tool_calls: calls.map((call) => ({ id: call['id'], type: 'function', function: { name: call['name'], arguments: JSON.stringify(call['input'] ?? {}) } })) }),
        },
      ]
    }
    const results = content.filter(({ type }) => type === 'tool_result')
    return [
      ...results.map((result) => ({ role: 'tool', tool_call_id: result['tool_use_id'], content: wordsIn(result['content']) })),
      ...(text === '' ? [] : [{ role, content: text }]),
    ]
  })
}

export const offered = (tools: readonly Tool[]): object[] =>
  tools.map(({ name, description, input_schema }) => ({ type: 'function', function: { name, description, parameters: input_schema } }))

const parsed = (said: unknown): unknown => {
  if (typeof said !== 'string') return said ?? {}
  try {
    return said.trim() === '' ? {} : JSON.parse(said)
  } catch {
    return null
  }
}

/** What it thought is nobody's answer. */
const THOUGHT = /<\|channel>thought[\s\S]*?<channel\|>|<think>[\s\S]*?<\/think>/g

/** Its answer as blocks, or null when half of it is missing: half a tool call must never run. */
export function heard(answered: Answered, id: () => string): { content: Block[]; more: boolean } | null {
  const [choice] = answered.choices ?? []
  if (choice?.message === undefined || choice.finish_reason === 'length') return null
  const { content, tool_calls: calls } = choice.message
  const used = (calls ?? []).map((call): Block => ({ type: 'tool_use', id: call.id ?? id(), name: call.function?.name ?? '', input: parsed(call.function?.arguments) }))
  // What it thought is nobody's answer, should it ever come in with one.
  const { text, calls: written } = unwritten((content ?? '').replace(THOUGHT, ''))
  for (const { name, input } of written) if (!used.some((each) => each['name'] === name)) used.push({ type: 'tool_use', id: id(), name, input })
  if (used.some((block) => block['input'] === null) || (text === '' && used.length === 0)) return null
  return { content: [...(text === '' ? [] : [{ type: 'text', text }]), ...used], more: used.length > 0 }
}

export type { Schema }
