/** An account behind a poor connection: nothing waited for, nothing lost, nothing claimed. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { type Kept, type Last, type Repositories, createMemoryRepositories, emptyState } from '../repositories'
import type { SessionService } from '../session'
import { leavingNothing, near } from '.'
import { Queue, WAITING_KEY, type Change } from './queue'
import { backoff, unreached } from './reach'

const CO = 'co_1'
const LOST = new Error('Could not write to customers: TypeError: Failed to fetch')
const REFUSED = new Error('Could not write to customers: value too long')
const later = async (ms = 0): Promise<void> => void (await vi.advanceTimersByTimeAsync(ms))

function shelf(): Kept & { readonly parts: Map<string, Record<string, unknown>> } {
  const parts = new Map<string, Record<string, unknown>>()
  return {
    parts,
    last: async (company): Promise<Last | null> => (parts.has(company) ? { at: '2026-12-27T10:00:00Z', parts: parts.get(company) ?? {} } : null),
    put: async (company, more) => void parts.set(company, { ...parts.get(company), ...more }),
    clear: async () => parts.clear(),
  }
}

/** The server's own repositories, which take the id they are given as the account's do. */
function server() {
  const state = emptyState()
  const memory = createMemoryRepositories(state)
  const calls: string[] = []
  const wrong: { next: Error | null; hangs: boolean } = { next: null, hangs: false }
  const said = async <T,>(what: string, work: () => Promise<T>): Promise<T> => {
    calls.push(what)
    if (wrong.next !== null) throw wrong.next
    return work()
  }
  const under: Repositories = {
    ...memory,
    customers: {
      ...memory.customers,
      list: (company) => said('list', () => memory.customers.list(company)),
      create: (row, ctx) =>
        said(`create ${row.name}`, async () => {
          const made = { ...row, id: ctx.id ?? 'made' }
          if (!state.customers.some(({ id }) => id === made.id)) state.customers.push(made)
          return made
        }),
      update: (id, patch, ctx) => said(`update ${String(patch.name ?? '')}`, () => memory.customers.update(id, patch, ctx)),
    },
    documents: {
      ...memory.documents,
      createDraft: (row, ctx) =>
        said('draft', async () => {
          const made = { ...row, id: ctx.id ?? 'made', issuedReference: null, frozenLabels: null }
          state.documents.push(made)
          return made
        }),
      updateDraft: (id, patch, ctx) => said('update draft', () => memory.documents.updateDraft(id, patch, ctx)),
      issue: (id, issued, ctx) => said('issue', () => memory.documents.issue(id, issued, ctx)),
    },
  }
  return { state, calls, wrong, under }
}
const bola = { companyId: CO, kind: 'person', name: 'Bola', labels: [] } as const
const draft = { companyId: CO, type: 'invoice', status: 'draft', currency: 'NGN', lineItems: [], totalMinor: 0 } as const
const key = (idempotencyKey: string, id?: string) => ({ idempotencyKey, ...(id === undefined ? {} : { id }) })

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  return () => vi.useRealTimers()
})

describe('a change is shown at once and sent behind', () => {
  it('answers before the server has, and is on the device until it has', async () => {
    const { under, state, wrong } = server()
    wrong.next = LOST
    const app = near(under, shelf())
    app.waiting?.open(CO)
    expect(await app.customers.create(bola, key('k1', 'c1'))).toEqual({ ...bola, id: 'c1' })
    expect(state.customers).toHaveLength(0)
    expect(app.waiting?.standing().pending).toBe(1)
    expect(Object.keys(localStorage).some((name) => name.startsWith(WAITING_KEY))).toBe(true)
    wrong.next = null
    await later(1_500)
    expect(state.customers.map(({ id }) => id)).toEqual(['c1'])
    expect(app.waiting?.standing()).toEqual({ pending: 0, failed: [] })
    expect(Object.keys(localStorage)).toEqual([])
  })

  it('is on every list read before it arrives', async () => {
    const { under, wrong } = server()
    const app = near(under, shelf())
    app.waiting?.open(CO)
    wrong.next = LOST
    await app.customers.create(bola, key('k1', 'c1'))
    // Reading gets through, and sending still does not.
    const list = vi.spyOn(under.customers, 'list').mockResolvedValue([])
    expect((await app.customers.list(CO)).map(({ name }) => name)).toEqual(['Bola'])
    expect(list).toHaveBeenCalled()
  })

  it('survives the app being closed, and is sent by the next one', async () => {
    const { under, wrong, state } = server()
    wrong.next = LOST
    const first = near(under, shelf())
    first.waiting?.open(CO)
    await first.customers.create(bola, key('k1', 'c1'))
    await first.customers.update('c1', { name: 'Bola Ventures', phone: undefined }, key('k2'))
    first.waiting?.close()
    wrong.next = null
    const next = near(under, shelf())
    next.waiting?.open(CO)
    await later(2_000)
    expect(state.customers.map(({ name }) => name)).toEqual(['Bola Ventures'])
    expect(Object.keys(localStorage)).toEqual([])
  })

  it('is on the copy kept here as well, when nothing can be read, and what is on it can be changed', async () => {
    const { under, wrong } = server()
    wrong.next = LOST
    const kept = shelf()
    await kept.put(CO, { customers: [{ ...bola, id: 'c0', name: 'Ada' }] })
    const first = near(under, kept)
    first.waiting?.open(CO)
    await first.customers.create(bola, key('k1', 'c1'))
    first.waiting?.close()
    const next = near(under, kept)
    next.waiting?.open(CO)
    expect(((await next.kept?.last(CO))?.parts['customers'] as { name: string }[]).map(({ name }) => name)).toEqual(['Bola', 'Ada'])
    // At once, and not after somebody has been waited for.
    expect(await next.customers.update('c0', { phone: '1' }, key('k2'))).toMatchObject({ name: 'Ada', phone: '1' })
  })

  it('is a whole document on that copy, as the account would give it back', async () => {
    // Without these two Home was a blank page after a draft was started with no signal.
    const { under, wrong } = server()
    wrong.next = LOST
    const kept = shelf()
    await kept.put(CO, { documents: [] })
    const first = near(under, kept)
    first.waiting?.open(CO)
    const shown = await first.documents.createDraft(draft, key('k1', 'd1'))
    first.waiting?.close()
    const next = near(under, kept)
    next.waiting?.open(CO)
    expect((await next.kept?.last(CO))?.parts['documents']).toEqual([shown])
    expect(shown).toMatchObject({ issuedReference: null, frozenLabels: null })
  })

  it('is not another business’s to send', async () => {
    const { under, wrong, calls } = server()
    wrong.next = LOST
    const first = near(under, shelf())
    first.waiting?.open(CO)
    await first.customers.create(bola, key('k1', 'c1'))
    first.waiting?.close()
    calls.length = 0
    const other = near(under, shelf())
    other.waiting?.open('co_2')
    await later(60_000)
    expect(calls).toEqual([])
    expect(Object.keys(localStorage)).toHaveLength(1)
  })

  it('taken off the screen when it is refused, said so, and can be tried again', async () => {
    const { under, wrong, state } = server()
    const app = near(under, shelf())
    app.waiting?.open(CO)
    wrong.next = REFUSED
    await app.customers.create(bola, key('k1', 'c1'))
    await later()
    expect(app.waiting?.standing().failed.map(({ change }) => change.id)).toEqual(['c1'])
    wrong.next = null
    expect(await app.customers.list(CO)).toEqual([])
    app.waiting?.retry()
    await later()
    expect(state.customers).toHaveLength(1)
    expect(app.waiting?.standing()).toEqual({ pending: 0, failed: [] })
  })
})

describe('what is final waits for the server', () => {
  const issued = { reference: 'INV-0001', frozenLabels: {} as never, totalMinor: 0 }

  it('issues after everything typed has arrived, and never before', async () => {
    const { under, calls, wrong } = server()
    const app = near(under, shelf())
    app.waiting?.open(CO)
    wrong.next = LOST
    await app.documents.createDraft(draft, key('k1', 'd1'))
    await app.documents.updateDraft('d1', { totalMinor: 500 }, key('k2'))
    let answered = false
    void app.documents.issue('d1', issued, key('k3')).then(() => (answered = true))
    await later(500)
    expect(answered).toBe(false)
    expect(calls).not.toContain('issue')
    wrong.next = null
    await later(3_000)
    expect(answered).toBe(true)
    expect(calls.slice(-3)).toEqual(['draft', 'update draft', 'issue'])
  })

  it('does not issue over a change that was refused', async () => {
    const { under, calls } = server()
    const app = near(under, shelf())
    app.waiting?.open(CO)
    await app.documents.createDraft(draft, key('k1', 'd1'))
    await later()
    vi.spyOn(under.documents, 'updateDraft').mockRejectedValue(REFUSED)
    await app.documents.updateDraft('d1', { totalMinor: 500 }, key('k2'))
    await expect(app.documents.issue('d1', issued, key('k3'))).rejects.toThrow()
    expect(calls).not.toContain('issue')
  })

  it('does not show a change to something issued as if it were kept', async () => {
    const { under } = server()
    const app = near(under, shelf())
    app.waiting?.open(CO)
    await app.documents.createDraft(draft, key('k1', 'd1'))
    await later()
    await app.documents.issue('d1', issued, key('k2'))
    await expect(app.documents.updateDraft('d1', { totalMinor: 9 }, key('k3'))).rejects.toThrow(/issued/)
  })
})

describe('one at a time, in order', () => {
  const change = (n: number, row: object = { n }): Change => ({ key: `k${n}`, table: 'customers', act: 'update', id: 'c1', row })

  it('puts two changes to one thing together, but never into the one on its way', async () => {
    const sent: Change[] = []
    let answer = (): void => undefined
    const queue = new Queue(async (each) => {
      sent.push(each)
      await new Promise<void>((done) => (answer = done))
    })
    await queue.open(CO)
    queue.add(change(1, { name: 'a' }))
    queue.add(change(2, { name: 'b' }))
    queue.add(change(3, { phone: '1' }))
    answer()
    await later()
    answer()
    await later()
    expect(sent.map(({ row }) => row)).toEqual([{ name: 'a' }, { name: 'b', phone: '1' }])
    expect(queue.standing().pending).toBe(0)
  })

  it('tries again further and further apart, and says yes to nothing it cannot keep', async () => {
    expect([0, 1, 2, 3, 9].map(backoff)).toEqual([1_000, 2_000, 4_000, 8_000, 30_000])
    const full = { ...localStorage, setItem: () => { throw new Error('QuotaExceededError') }, getItem: () => null, removeItem: () => undefined } as unknown as Storage
    const queue = new Queue(async () => undefined, full)
    await queue.open(CO)
    expect(queue.add(change(1))).toBe(false)
    expect(queue.standing().pending).toBe(0)
  })

  it('knows no answer from a no', () => {
    for (const said of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'NetworkError when attempting to fetch resource.', 'TimeoutError: signal timed out', 'JWT expired']) expect(unreached(new Error(said)), said).toBe(true)
    for (const said of ['duplicate key value violates unique constraint', "Could not find the table 'public.requests' in the schema cache", 'invoice d1 is issued and immutable']) expect(unreached(new Error(said)), said).toBe(false)
  })
})

describe('lists with pictures in them', () => {
  it('asks only for what is not here already', async () => {
    const { under } = server()
    const rows = [{ id: 'a', mark: '1' }, { id: 'b', mark: '1' }]
    const asked: string[][] = []
    const news = async (_: string, known: ReadonlyMap<string, string>) => {
      const fresh = rows.filter(({ id, mark }) => known.get(id) !== mark)
      asked.push(fresh.map(({ id }) => id))
      return { all: rows.map(({ id, mark }) => [id, mark] as const), fresh: fresh as never[] }
    }
    const kept = shelf()
    const over = () => near({ ...under, requests: { ...under.requests, news } }, kept)
    await over().requests.list(CO)
    rows[1] = { id: 'b', mark: '2' }
    // A new page, with what the last one kept.
    const now = await over().requests.list(CO)
    expect(asked).toEqual([['a', 'b'], ['b']])
    expect(now).toEqual(rows)
  })
})

describe('signing out', () => {
  it('leaves no copy of the records behind, by hand or by the server', async () => {
    for (const how of ['by hand', 'by the server'] as const) {
      const kept = shelf()
      await kept.put(CO, { customers: [bola] })
      const session = { signOut: async () => undefined, current: async () => ({ kind: 'signed_out' }) } as unknown as SessionService
      const mine = leavingNothing(session, near(server().under, kept))
      await (how === 'by hand' ? mine.signOut() : mine.current())
      expect(kept.parts.size, how).toBe(0)
    }
  })
})
