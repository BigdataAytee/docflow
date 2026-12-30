/**
 * WHAT OF A CONVERSATION IS SENT AGAIN. Every word sent is taken off the day's
 * allowance, so only the last few exchanges go as they were said. What came
 * before is in the running state (`threads.ts`), a line each, and the whole of
 * it is never sent. What was read off a file or looked up goes in full with the
 * question it came with and the next: after that it can be looked up again.
 */
import type { AssistantBlock, AssistantMessage } from '../../data/assistant'
import { WHOLE } from './threads'

/** With everything it looked up. */
const IN_FULL = 2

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

export interface Told {
  /** The day and the business. */
  readonly context: string
  /** What the conversation is about by now. Empty when there is nothing to say. */
  readonly state: string
}

/** As much as would ever be sent again, for a conversation put away. */
export const lastOf = (messages: readonly AssistantMessage[]): readonly AssistantMessage[] => messages.slice(messages.flatMap((message, index) => (begins(message) ? [index] : [])).at(-WHOLE) ?? 0)

export function trimmed(messages: readonly AssistantMessage[], { context, state }: Told): readonly AssistantMessage[] {
  const starts = messages.flatMap((message, index) => (begins(message) ? [index] : [])).slice(-WHOLE)
  return starts.flatMap((start, at): AssistantMessage[] => {
    const blocks = blocksOf(messages[start] as AssistantMessage)
    const rest = messages.slice(start + 1, starts[at + 1])
    const opens = at === 0 ? [{ type: 'text', text: context }] : []
    if (at >= starts.length - IN_FULL) {
      // Before the words themselves, which come last, and only with the question it was worked out for.
      const about = at === starts.length - 1 && state !== '' ? [{ type: 'text', text: `<state>\n${state}\n</state>` }] : []
      return [{ role: 'user', content: [...opens, ...about, ...blocks] }, ...rest]
    }
    const said = rest.filter(({ role }) => role === 'assistant').flatMap((message) => wordsOf(blocksOf(message)))
    return [
      { role: 'user', content: [...opens, ...wordsOf(blocks).map(short)] },
      { role: 'assistant', content: said.length === 0 ? [{ type: 'text', text: '(Done.)' }] : said },
    ]
  })
}
