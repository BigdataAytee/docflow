/**
 * The one piece of server code this app has of its own (`docs/deploy/assistant.md`).
 *
 * Only addresses under /api/ come here (`wrangler.jsonc`); the app is plain
 * files and never waits for this.
 */
// @ts-expect-error — given by Cloudflare's own runtime; the app never builds it.
import { DurableObject } from 'cloudflare:workers'

import { ACCOUNT_FILE, keptAwake, people } from './account.ts'
import { Counter, type Sql, type Switched } from './counter.ts'
import { asksLive, gathered, live } from './live.ts'
import type { Answered } from './model.ts'
import { pictures } from './read.ts'
import { type Counting, type Deps, type Reply, assistant, no } from './rules.ts'

interface Env {
  readonly AI: { run(model: string, request: object, options?: object): Promise<unknown> }
  readonly ASSETS: { fetch(address: string): Promise<Response> }
  readonly COUNT: { getByName(name: string): Counting }
}

/** One of these for everybody, because the day's allowance is one. */
export class Count extends DurableObject {
  private readonly counter: Counter
  constructor(state: { readonly storage: { readonly sql: Sql } }, env: Env) {
    super(state, env)
    this.counter = new Counter(state.storage.sql)
  }
  used(): number {
    return this.counter.used()
  }
  take(person: string, most: number, unlimited?: boolean): string {
    return this.counter.take(person, most, unlimited)
  }
  settle(day: string, most: number, cost: number): number {
    return this.counter.settle(day, most, cost)
  }
  emptied(): void {
    this.counter.emptied()
  }
  told(company: string): string {
    return this.counter.told(company)
  }
  tell(company: string, words: string): void {
    this.counter.tell(company, words)
  }
  isOn(company: string, what: Switched): boolean {
    return this.counter.isOn(company, what)
  }
  turn(company: string, what: Switched, on: boolean): void {
    this.counter.turn(company, what, on)
  }
}

/** Between requests to the same machine, so that a conversation is not looked up twice. */
let personOf: Deps['personOf'] | null = null

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

export default {
  /** Every day (`triggers`, wrangler.jsonc): a holiday must not cost anybody their account. */
  async scheduled(_when: unknown, env: Env): Promise<void> {
    if (!(await keptAwake(() => env.ASSETS.fetch(`https://docflow${ACCOUNT_FILE}`)))) console.warn('The database did not answer its daily question.')
  },
  async fetch(request: Request, env: Env, context: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    const { origin, pathname } = new URL(request.url)
    const answer = { '/api/assistant': assistant, '/api/read': pictures }[pathname]
    if (answer === undefined || !['GET', 'POST'].includes(request.method)) return new Response('Not found', { status: 404 })
    personOf ??= people(() => env.ASSETS.fetch(`${origin}${ACCOUNT_FILE}`))
    const deps: Deps = {
      personOf,
      count: env.COUNT.getByName('all'),
      ask: async (model, asked, about, tell) => {
        const said = await env.AI.run(model, tell === undefined ? asked : { ...asked, stream: true, stream_options: { include_usage: true } }, { extraHeaders: { 'x-session-affinity': about } })
        return tell !== undefined && said instanceof ReadableStream ? gathered(said, tell) : (said as Answered)
      },
      id: () => `call_${crypto.randomUUID()}`,
    }
    const failed = (cause: unknown): Reply => {
      // No count, no asking.
      console.warn('Nothing was answered:', cause instanceof Error ? cause.message : cause)
      return no('failed')
    }
    if (answer === assistant && asksLive(request)) {
      const { body, done } = live((tell) => assistant(request, deps, tell).catch(failed))
      // Counted right even when whoever asked has gone. Asked of it by name: taken off it, Cloudflare refuses.
      context.waitUntil(done)
      return new Response(body, { headers: { ...HEADERS, 'content-type': 'text/event-stream' } })
    }
    const said = await answer(request, deps).catch(failed)
    return new Response(JSON.stringify(said), { headers: HEADERS })
  },
}
