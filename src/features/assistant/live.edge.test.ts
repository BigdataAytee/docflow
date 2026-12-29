/** An answer heard as it is written: the same answer, and nothing shown that should not be. */
import { describe, expect, it, vi } from 'vitest'

import { asksLive, events, gathered, live, outLoud } from '../../../worker/live'
import { costOf, heard } from '../../../worker/model'

const letters = new TextEncoder()
/** Cut up wherever the line likes, in the middle of a letter too. */
const stream = (text: string, size = 7): ReadableStream<Uint8Array> => {
  const bytes = letters.encode(text)
  let at = 0
  return new ReadableStream({ pull: (out) => (at >= bytes.length ? out.close() : out.enqueue(bytes.slice(at, (at += size)))) })
}
const said = (...pieces: (object | string)[]): string => pieces.map((piece) => `data: ${typeof piece === 'string' ? piece : JSON.stringify(piece)}\n\n`).join('')
const word = (content: string, finish_reason: string | null = null) => ({ choices: [{ delta: { content }, finish_reason }] })
const call = (index: number, name: string | null, given: string, id?: string) => ({ choices: [{ delta: { tool_calls: [{ index, ...(id === undefined ? {} : { id }), function: { ...(name === null ? {} : { name }), arguments: given } }] } }] })
const all = async (body: ReadableStream<Uint8Array>): Promise<unknown[]> => {
  const found: unknown[] = []
  for await (const each of events(body)) found.push(JSON.parse(each))
  return found
}

describe('putting it together', () => {
  it('tells the words so far, and gives the whole with what it cost', async () => {
    const told: string[] = []
    const whole = await gathered(stream(said(word('Okoro owes '), word('₦9,000'), word('.', 'stop'), { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } }, '[DONE]')), (soFar) => told.push(soFar))
    expect(told).toEqual(['Okoro owes ', 'Okoro owes ₦9,000', 'Okoro owes ₦9,000.'])
    expect(heard(whole, () => 'x')).toEqual({ content: [{ type: 'text', text: 'Okoro owes ₦9,000.' }], more: false })
    expect(whole.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5 })
  })

  it('puts tool calls together out of their pieces, two at once', async () => {
    const whole = await gathered(stream(said(call(0, 'search_records', '{"wor', 'a'), call(1, 'read_document', '{"id":"d1"}', 'b'), call(0, null, 'ds":"Okoro"}'), { choices: [{ delta: {}, finish_reason: 'tool_calls' }] }, '[DONE]')), () => undefined)
    expect(heard(whole, () => 'x')?.content).toEqual([
      { type: 'tool_use', id: 'a', name: 'search_records', input: { words: 'Okoro' } },
      { type: 'tool_use', id: 'b', name: 'read_document', input: { id: 'd1' } },
    ])
  })

  it('understands the other way they say it, and passes over what is not anything', async () => {
    const whole = await gathered(stream(said({ response: 'No' }, 'nonsense', { response: 'body.' }, '[DONE]')), () => undefined)
    expect(heard(whole, () => 'x')?.content).toEqual([{ type: 'text', text: 'Nobody.' }])
  })

  it('takes one that just stops for half an answer, and one that says why for a refusal', async () => {
    expect(heard(await gathered(stream(said(word('I have ma'))), () => undefined), () => 'x')).toBeNull()
    await expect(gathered(stream(said({ error: { code: 3040, message: 'Capacity' } })), () => undefined)).rejects.toThrow(/3040/)
  })

  it('charges for what was heard when nothing says what was used', async () => {
    const whole = await gathered(stream(said(word('a'.repeat(300), 'stop'), '[DONE]')), () => undefined)
    expect(costOf(whole, 500, 'b'.repeat(3_000))).toBeGreaterThan(0)
    expect(costOf(whole, 500, 'b'.repeat(3_000))).toBeLessThan(20)
  })

  it('shows nothing of what it thinks', () => {
    expect(outLoud('<|channel>thought They owe')).toBe('')
    expect(outLoud('<think>hm</think>Nobody')).toBe('Nobody')
    expect(outLoud('Nobody <|chan')).toBe('Nobody ')
    expect(outLoud('5 < 6 and')).toBe('5 < 6 and')
  })
})

describe('on its way to the browser', () => {
  it('sends the words as they come, starts again when it did, and ends with the whole', async () => {
    let at = 0
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (at += 100))
    const whole = { ok: true, content: [], more: false }
    const { body } = live(async (tell) => {
      tell('No')
      tell('Nobody')
      tell('Yes')
      return whole
    })
    expect(await all(body)).toEqual([{ more: 'No' }, { more: 'body' }, { anew: 'Yes' }, whole])
    clock.mockRestore()
  })

  it('is finished with even when nobody is listening any more', async () => {
    let isDone = false
    const { body, done } = live(async (tell) => {
      await Promise.resolve()
      await body.cancel()
      tell('a')
      isDone = true
      return { ok: true }
    })
    await done
    expect(isDone).toBe(true)
  })

  it('says it is still there while nothing is written, and stops when it is done', async () => {
    vi.useFakeTimers()
    try {
      let finish = (): void => undefined
      const { body, done } = live(() => new Promise<object>((end) => (finish = () => end({ ok: true }))))
      const text = new Response(body).text()
      await vi.advanceTimersByTimeAsync(35_000)
      finish()
      await done
      expect(await text).toBe(`${':\n\n'.repeat(4)}data: {"ok":true}\n\n`)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('is closed even when what it waited for broke', async () => {
    const { body, done } = live(() => Promise.reject(new Error('broken')))
    const text = new Response(body).text()
    await expect(done).rejects.toThrow('broken')
    expect(await text).toBe(':\n\n')
  })

  it('is only for whoever asks for it', () => {
    const asks = (method: string, accept: string) => asksLive(new Request('https://x/api/assistant', { method, headers: { accept } }))
    expect(asks('POST', 'text/event-stream')).toBe(true)
    expect(asks('POST', 'application/json')).toBe(false)
    expect(asks('GET', 'text/event-stream')).toBe(false)
  })
})
