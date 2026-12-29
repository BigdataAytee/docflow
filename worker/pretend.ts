/**
 * For the tests: what Cloudflare gives the Worker, and as strict about it. Taken
 * off what it belongs to, each of these refuses, as the real ones do. The Worker
 * itself never sees this file (`vite.config.ts`).
 */
export class DurableObject {}

class Belongs {
  readonly #mine = true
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
/** The app's own files. Where the accounts are is one of them, and the accounts are pretended too. */
class Assets extends Belongs {
  fetch(): Promise<Response> {
    this.held()
    return Promise.resolve(Response.json({ url: 'https://accounts.example', key: 'public' }))
  }
}
const people = globalThis.fetch
const accounts = (address: string): Response =>
  Response.json(address.includes('/auth/') ? { id: 'user' } : [{ company_id: 'company', role: 'owner', letterhead: null }])

class Counts extends Belongs {
  used = (): Promise<number> => Promise.resolve(0)
  take = (): Promise<string> => Promise.resolve('2026-12-29')
  settle = (): Promise<number> => Promise.resolve(1)
  emptied = (): Promise<void> => Promise.resolve()
  told = (): Promise<string> => Promise.resolve('')
  tell = (): Promise<void> => Promise.resolve()
  isOn = (): Promise<boolean> => Promise.resolve(true)
  turn = (): Promise<void> => Promise.resolve()
}

interface Asked {
  readonly messages: readonly { readonly role: string; readonly content?: string }[]
  readonly stream?: boolean
}
/** What it would say: the words, or the tools it asks for. */
type Says = (asked: Asked) => { readonly content?: string; readonly tool_calls?: readonly object[] }

class Model extends Belongs {
  constructor(private readonly says: Says) {
    super()
  }
  run(_model: string, asked: Asked): Promise<unknown> {
    this.held()
    const message = this.says(asked)
    if (asked.stream !== true) return Promise.resolve({ choices: [{ finish_reason: 'stop', message }] })
    const pieces = message.content === undefined ? [message] : message.content.split(/(?<= )/).map((content) => ({ content }))
    return Promise.resolve(new Response([...pieces.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`), 'data: [DONE]\n\n'].join('')).body)
  }
}

export function pretendCloudflare(says: Says) {
  globalThis.fetch = (async (address: string, how?: RequestInit) => (String(address).startsWith('https://accounts.example') ? accounts(address) : people(address, how))) as typeof fetch
  const count = new Counts()
  return { context: new Context(), env: { AI: new Model(says), ASSETS: new Assets(), COUNT: { getByName: () => count } } }
}
