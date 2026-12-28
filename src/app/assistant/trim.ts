/**
 * WHAT OF A CONVERSATION IS SENT AGAIN. Every word sent is taken off the day's
 * allowance, so only the last few exchanges go in full.
 * Of those before, what was said on either side stays, and what was looked up
 * or read off a file does not: it can be looked up again.
 */
import type { AssistantBlock, AssistantMessage } from '../../data/assistant'

/** "The one before that" has to be there to be meant. */
const KEPT_WHOLE = 4

const blocksOf = ({ content }: AssistantMessage): readonly AssistantBlock[] => (typeof content === 'string' ? [{ type: 'text', text: content }] : content)
const wordsOf = (blocks: readonly AssistantBlock[]): AssistantBlock[] => blocks.filter(({ type, text }) => type === 'text' && !String(text).startsWith('<found'))
/** A person's turn begins where there are words and no answers to a tool. */
const begins = (message: AssistantMessage): boolean => message.role === 'user' && !blocksOf(message).some(({ type }) => type === 'tool_result')

const short = (block: AssistantBlock): AssistantBlock => ({
  type: 'text',
  text: String(block['text'])
    .replace(/(<file id="([^"]*)"[^>]*>)[\s\S]*?(<\/file>)/g, '$1(read_document $2 gives its words again)$3')
    .replace(/<request>[\s\S]*?"request_id":"([^"]*)"[\s\S]*?<\/request>/g, '<request>(read_request $1 gives it again)</request>'),
})

export function trimmed(messages: readonly AssistantMessage[], cards: readonly string[]): readonly AssistantMessage[] {
  const starts = messages.flatMap((message, index) => (begins(message) ? [index] : []))
  const whole = starts.at(-KEPT_WHOLE) ?? 0
  if (whole === 0) return messages
  const before: AssistantMessage[] = []
  for (const [at, start] of starts.entries()) {
    if (start >= whole) break
    const first = messages[start]
    const rest = messages.slice(start + 1, starts[at + 1])
    if (first === undefined) continue
    const said = rest.filter(({ role }) => role === 'assistant').flatMap((message) => wordsOf(blocksOf(message)))
    before.push({ role: 'user', content: wordsOf(blocksOf(first)).map(short) }, { role: 'assistant', content: said.length === 0 ? [{ type: 'text', text: '(Done.)' }] : said })
  }
  const [next, ...later] = messages.slice(whole)
  if (next === undefined) return messages
  const note = cards.length === 0 ? [] : [{ type: 'text', text: `<note>Cards shown so far, which read_document opens: ${cards.join('; ')}.</note>` }]
  return [...before, { role: 'user', content: [...note, ...blocksOf(next)] }, ...later]
}
