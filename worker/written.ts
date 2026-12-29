/**
 * A TOOL THE MODEL WROTE OUT INSTEAD OF CALLING. Now and then it ends an answer
 * with `show_screen(screen='request', id='…')`, and somebody read that on their
 * phone (29 Dec 2026). It is taken out of the words and done, as was meant.
 */
import { TOOLS } from './tools.ts'

const NAMES = TOOLS.map(({ name }) => name).join('|')
const BEGINS = new RegExp(String.raw`(?:\x60{3}\w*\s*|\x60|<\|?tool_call\|?>\s*(?:call:)?)?\b(?:print\()?(${NAMES})\s*([({])`)
/** From there on nothing is for anybody to read, while it is still being written. */
export const HALF_WRITTEN = new RegExp(`${BEGINS.source}[\\s\\S]*$`)

const CLOSES: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' }

/** The end of what was opened just before `from`, minding what is in quotes. Cut at every comma outside them. */
function within(text: string, from: number, open: string): { readonly end: number; readonly parts: readonly string[] } | null {
  const waiting = [CLOSES[open] ?? '']
  const parts: string[] = []
  let quote = ''
  let start = from
  for (let at = from; at < text.length; at += 1) {
    const letter = text[at] ?? ''
    if (quote !== '') {
      if (letter === '\\') at += 1
      else if (letter === quote) quote = ''
    } else if (letter === '"' || letter === "'") quote = letter
    else if (CLOSES[letter] !== undefined) waiting.push(CLOSES[letter] ?? '')
    else if (letter === waiting.at(-1)) {
      waiting.pop()
      if (waiting.length === 0) return { end: at, parts: [...parts, text.slice(start, at)].map((part) => part.trim()).filter((part) => part !== '') }
    } else if (letter === ',' && waiting.length === 1) {
      parts.push(text.slice(start, at))
      start = at + 1
    }
  }
  return null
}

const NOT_ONE = Symbol('not a value')
function valueOf(said: string): unknown {
  const text = said.trim()
  const [open = ''] = text
  if (open === '"' || open === "'") return text.length > 1 && text.endsWith(open) ? text.slice(1, -1).replace(/\\(.)/g, (_all, letter: string) => (letter === 'n' ? '\n' : letter)) : NOT_ONE
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  if (/^true$/i.test(text)) return true
  if (/^false$/i.test(text)) return false
  if (/^(none|null)$/i.test(text)) return null
  if (open !== '[' && open !== '{') return NOT_ONE
  const inside = within(text, 1, open)
  if (inside === null || inside.end !== text.length - 1) return NOT_ONE
  if (open === '{') return named(inside.parts) ?? NOT_ONE
  const all = inside.parts.map(valueOf)
  return all.includes(NOT_ONE) ? NOT_ONE : all
}
/** `screen='request'` and `"screen": "request"` alike. */
function named(parts: readonly string[]): Record<string, unknown> | null {
  const held: Record<string, unknown> = {}
  for (const part of parts) {
    const [whole, name] = /^["']?([a-z_]+)["']?\s*[=:]\s*/i.exec(part) ?? []
    const value = whole === undefined ? NOT_ONE : valueOf(part.slice(whole.length))
    if (name === undefined || value === NOT_ONE) return null
    held[name] = value
  }
  return held
}

export interface Written {
  readonly text: string
  readonly calls: readonly { readonly name: string; readonly input: Record<string, unknown> }[]
}
export function unwritten(said: string): Written {
  const calls: { name: string; input: Record<string, unknown> }[] = []
  let text = said
  for (;;) {
    const found = BEGINS.exec(text)
    if (found === null) return { text: text.trim(), calls }
    const [whole, name = '', open = ''] = found
    const inside = within(text, found.index + whole.length, open)
    // Half of one is never done, and never shown.
    if (inside === null) return { text: text.slice(0, found.index).trim(), calls }
    const [only = ''] = inside.parts
    const input = open === '(' && inside.parts.length === 1 && only.startsWith('{') ? valueOf(only) : named(inside.parts)
    if (input !== null && typeof input === 'object') calls.push({ name, input: input as Record<string, unknown> })
    const after = text.slice(inside.end + 1).replace(/^\)?\s*(?:<\/?\|?\/?tool_call\|?>|\x60{1,3})?/, '')
    text = `${text.slice(0, found.index).trimEnd()}\n${after}`
  }
}
