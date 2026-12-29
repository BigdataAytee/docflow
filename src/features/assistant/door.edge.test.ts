/**
 * THE DOOR ITSELF, opened. Everything behind it was driven by tests and the few
 * lines in front never were, so a mistake there answered every question with a
 * crash (28 Dec 2026). What Cloudflare hands over refuses to be taken off the
 * thing it belongs to, and so does what is handed over here.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import door from '../../../worker/index'
import { events } from '../../../worker/live'

/** As Cloudflare's own things are. */
class Belongs {
  #mine = true
  protected held(): void {
    if (!this.#mine) throw new TypeError('Illegal invocation')
  }
}
class Context extends Belongs {
  readonly waited: Promise<unknown>[] = []
  waitUntil(work: Promise<unknown>): void {
    this.held()
    this.waited.push(work)
  }
}
class Assets extends Belongs {
  fetch(): Promise<Response> {
    this.held()
    return Promise.resolve(Response.json({ url: 'https://records.example', key: 'public' }))
  }
}
class Counts extends Belongs {
  readonly settled: number[] = []
  used = (): Promise<number> => Promise.resolve(0)
  take = (): Promise<string> => Promise.resolve('2026-12-29')
  settle = (_day: string, _most: number, cost: number): Promise<number> => Promise.resolve(this.settled.push(cost))
  emptied = (): Promise<void> => Promise.resolve()
  told = (): Promise<string> => Promise.resolve('')
  tell = (): Promise<void> => Promise.resolve()
  isOn = (): Promise<boolean> => Promise.resolve(true)
  turn = (): Promise<void> => Promise.resolve()
}
class Model extends Belongs {
  run(_model: string, asked: { readonly stream?: boolean }): Promise<unknown> {
    this.held()
    if (asked.stream !== true) return Promise.resolve({ choices: [{ finish_reason: 'stop', message: { content: 'Ten tyres.' } }] })
    const said = ['Ten ', 'tyres.'].map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
    return Promise.resolve(new Response([...said, 'data: [DONE]\n\n'].join('')).body)
  }
}

const opened = () => {
  const context = new Context()
  const count = new Counts()
  const env = { AI: new Model(), ASSETS: new Assets(), COUNT: { getByName: () => count } }
  const ask = (path: string, how: RequestInit = {}) => door.fetch(new Request(`https://app.example${path}`, how), env as never, context)
  return { context, count, ask }
}
const question = (accept: string): RequestInit => ({
  method: 'POST',
  headers: { accept, authorization: 'Bearer somebody' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'What is the latest order about?' }] }),
})

const signedIn = () =>
  vi.stubGlobal('fetch', (address: string) =>
    Promise.resolve(Response.json(String(address).includes('/auth/') ? { id: 'user' } : [{ company_id: 'company', role: 'owner', status: 'active', letterhead: null, user_id: 'user' }])),
  )

describe('the door to the assistant', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers a question as it is written, and counts it after', async () => {
    signedIn()
    const { ask, context } = opened()
    const answer = await ask('/api/assistant', question('text/event-stream'))
    expect(answer.headers.get('content-type')).toBe('text/event-stream')
    const said: string[] = []
    for await (const each of events(answer.body as ReadableStream<Uint8Array>)) said.push(each)
    expect(JSON.parse(said.at(-1) ?? '')).toMatchObject({ ok: true, content: [{ type: 'text', text: 'Ten tyres.' }] })
    expect(context.waited).toHaveLength(1)
  })

  it('answers one at once, and says how it stands', async () => {
    signedIn()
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
