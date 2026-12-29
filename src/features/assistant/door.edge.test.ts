/**
 * THE DOOR ITSELF, opened. Everything behind it was driven by tests and the few
 * lines in front never were, so a mistake there answered every question with a
 * crash (28 Dec 2026). What Cloudflare hands over refuses to be taken off the
 * thing it belongs to, and so does what is handed over here.
 */
import { describe, expect, it } from 'vitest'

import door from '../../../worker/index'
import { events } from '../../../worker/live'
import { pretendCloudflare } from '../../../worker/pretend'

const opened = () => {
  const { env, context } = pretendCloudflare(() => ({ content: 'Ten tyres.' }))
  return { context, ask: (path: string, how: RequestInit = {}) => door.fetch(new Request(`https://app.example${path}`, how), env as never, context) }
}
const question = (accept: string): RequestInit => ({
  method: 'POST',
  headers: { accept, authorization: 'Bearer somebody' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'What is the latest order about?' }] }),
})

describe('the door to the assistant', () => {
  it('answers a question as it is written, and counts it after', async () => {
    const { ask, context } = opened()
    const answer = await ask('/api/assistant', question('text/event-stream'))
    expect(answer.headers.get('content-type')).toBe('text/event-stream')
    const said: string[] = []
    for await (const each of events(answer.body as ReadableStream<Uint8Array>)) said.push(each)
    expect(JSON.parse(said.at(-1) ?? '')).toMatchObject({ ok: true, content: [{ type: 'text', text: 'Ten tyres.' }] })
    expect(context.waited).toHaveLength(1)
  })

  it('answers one at once, and says how it stands', async () => {
    const { ask } = opened()
    expect(await (await ask('/api/assistant', question('application/json'))).json()).toMatchObject({ ok: true, content: [{ text: 'Ten tyres.' }] })
    expect(await (await ask('/api/assistant', { headers: { authorization: 'Bearer somebody' } })).json()).toMatchObject({ ok: true, on: true })
  })

  it('says who is not signed in, and what is not here', async () => {
    const { ask } = opened()
    expect(await (await ask('/api/assistant')).json()).toEqual({ ok: false, reason: 'signed_out' })
    expect((await ask('/api/other')).status).toBe(404)
  })
})
