/**
 * AN ANSWER AS IT IS WRITTEN, for somebody watching it over a slow line
 * (owner, 28 Dec 2026). The whole of it still comes last, and that is the one
 * the app acts on: half a tool call never runs.
 */
import type { Answered, Usage } from './model.ts'
import { HALF_WRITTEN } from './written.ts'

/** All of the words so far, each time there are more. */
export type Tell = (soFar: string) => void

const EVERY_MS = 80
/** While it thinks nothing is written, and a phone's network lets go of a line that is silent. */
const STILL_HERE_MS = 10_000

export const asksLive = (request: Request): boolean => request.method === 'POST' && (request.headers.get('accept') ?? '').includes('text/event-stream')

/** Each `data:` line of a stream, whole, however it was cut up on the way. */
export async function* events(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader()
  const letters = new TextDecoder()
  let rest = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      rest += done ? `${letters.decode()}\n` : letters.decode(value, { stream: true })
      const lines = rest.split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const line of lines) if (line.startsWith('data:')) yield line.slice(5).trim()
      if (done) return
    }
  } finally {
    // Whoever was listening has stopped, so nothing more is sent.
    void reader.cancel().catch(() => undefined)
  }
}

/** What may be shown of it: none of what it thinks, nor half a mark that it is about to. */
export const outLoud = (written: string): string =>
  written
    .replace(/<\|channel>thought[\s\S]*?(<channel\|>|$)|<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/<[|/a-z]*$/, '')
    .replace(HALF_WRITTEN, '')
    .trimStart()

type Calls = readonly { readonly index?: number; readonly id?: string | null; readonly function?: { readonly name?: string | null; readonly arguments?: string | null } }[] | null
/** Cloudflare does not write down what a piece looks like, so both ways its models say it are understood. */
interface Piece {
  readonly choices?: readonly {
    readonly finish_reason?: string | null
    readonly delta?: {
      readonly content?: string | null
      readonly tool_calls?: Calls
      readonly reasoning?: string | null
      readonly reasoning_content?: string | null
    }
  }[]
  readonly usage?: Usage | null
  /** The other way Cloudflare's models say it. */
  readonly response?: string | null
  readonly tool_calls?: Calls
  readonly error?: unknown
}

const pieceOf = (said: string): Piece | null => {
  try {
    const piece: unknown = JSON.parse(said)
    return piece !== null && typeof piece === 'object' ? piece : null
  } catch {
    return null
  }
}

/** The model's own pieces, put together into the answer it would have given at once. */
export async function gathered(stream: ReadableStream<Uint8Array>, tell: Tell): Promise<Answered> {
  let content = ''
  let wrote = 0
  let finish: string | null = null
  let usage: Usage | undefined
  const calls = new Map<number, { id?: string; name: string; said: string }>()
  for await (const each of events(stream)) {
    if (each === '[DONE]') {
      finish ??= 'stop'
      break
    }
    const piece = pieceOf(each)
    if (piece === null) continue
    if (piece.error !== undefined && piece.error !== null) throw new Error(JSON.stringify(piece.error))
    // Every piece may say how much so far; the last is the whole.
    usage = piece.usage ?? usage
    const [choice] = piece.choices ?? []
    finish = choice?.finish_reason ?? finish
    const delta = choice === undefined ? { content: piece.response, tool_calls: piece.tool_calls, reasoning: null, reasoning_content: null } : choice.delta
    wrote += (delta?.reasoning ?? delta?.reasoning_content ?? '').length
    for (const [at, call] of (delta?.tool_calls ?? []).entries()) {
      const index = call.index ?? at
      const held = calls.get(index) ?? { name: '', said: '' }
      const { name, arguments: said } = call.function ?? {}
      wrote += (name ?? '').length + (said ?? '').length
      calls.set(index, { ...held, ...(call.id == null ? {} : { id: call.id }), name: held.name + (name ?? ''), said: held.said + (said ?? '') })
    }
    if (delta?.content == null || delta.content === '') continue
    content += delta.content
    wrote += delta.content.length
    tell(outLoud(content))
  }
  return {
    choices: [
      {
        // It stopped with no word of why: cut off, and what there is may be half of it.
        finish_reason: finish ?? 'length',
        message: { content, tool_calls: [...calls.values()].map(({ id, name, said }) => ({ ...(id === undefined ? {} : { id }), function: { name, arguments: said } })) },
      },
    ],
    ...(usage === undefined ? {} : { usage }),
    wrote,
  }
}

/** The answer on its way to the browser: `more` of it, `anew` when it began again, and at the end the whole. */
export function live(work: (tell: Tell) => Promise<object>): { readonly body: ReadableStream<Uint8Array>; readonly done: Promise<void> } {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const letters = new TextEncoder()
  // Whoever asked may have gone, and that is no reason to stop counting.
  const send = (said: string): Promise<void> => writer.write(letters.encode(said)).catch(() => undefined)
  let sent = ''
  let last = 0
  const tell: Tell = (soFar) => {
    if (soFar === sent || (soFar.startsWith(sent) && Date.now() - last < EVERY_MS)) return
    void send(`data: ${JSON.stringify(soFar.startsWith(sent) ? { more: soFar.slice(sent.length) } : { anew: soFar })}\n\n`)
    sent = soFar
    last = Date.now()
  }
  const done = (async () => {
    // At once, so that a slow line knows it was heard.
    void send(':\n\n')
    const here = setInterval(() => void send(':\n\n'), STILL_HERE_MS)
    try {
      await send(`data: ${JSON.stringify(await work(tell))}\n\n`)
    } finally {
      clearInterval(here)
      await writer.close().catch(() => undefined)
    }
  })()
  return { body: readable, done }
}
