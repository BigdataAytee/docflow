/**
 * The one piece of server code this app has of its own (`docs/deploy/assistant.md`).
 *
 * Only addresses under /api/ come here (`wrangler.jsonc`); the app is plain
 * files and never waits for this.
 */
// @ts-expect-error — given by Cloudflare's own runtime; the app never builds it.
import { DurableObject } from 'cloudflare:workers'

import { ACCOUNT_FILE, people } from './account.ts'
import { Counter, type Sql, type Switched } from './counter.ts'
import type { Answered } from './model.ts'
import { pictures } from './read.ts'
import { type Counting, type Deps, assistant, no } from './rules.ts'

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
  async fetch(request: Request, env: Env): Promise<Response> {
    const { origin, pathname } = new URL(request.url)
    const answer = { '/api/assistant': assistant, '/api/read': pictures }[pathname]
    if (answer === undefined || !['GET', 'POST'].includes(request.method)) return new Response('Not found', { status: 404 })
    personOf ??= people(() => env.ASSETS.fetch(`${origin}${ACCOUNT_FILE}`))
    const said = await answer(request, {
      personOf,
      count: env.COUNT.getByName('all'),
      ask: async (model, asked, about) => (await env.AI.run(model, asked, { extraHeaders: { 'x-session-affinity': about } })) as Answered,
      id: () => `call_${crypto.randomUUID()}`,
    }).catch((cause: unknown) => {
      // No count, no asking.
      console.warn('Nothing was answered:', cause instanceof Error ? cause.message : cause)
      return no('failed')
    })
    return new Response(JSON.stringify(said), { headers: HEADERS })
  },
}
