/**
 * AN ACCOUNT'S REPOSITORIES OVER A POOR CONNECTION (owner, 28 Dec 2026).
 *
 * What only changes words shows at once and is sent behind (`queue.ts`): a new
 * draft, what is typed on one, a customer, an expense, the business's details.
 * What makes something final, or is money (issuing, a payment, a signature),
 * still answers only when the server has: it is asked again when nobody
 * answered, and after everything that was waiting before it.
 */
import type { AssetRecord, Company, Customer, DocumentRecord, Expense, Kept, Last, MutationContext, News, Repositories, RequestRecord, SavedItem, ShareEvent } from '../repositories'
import { isDraft } from '../../domain/documents/lifecycle'
import { forgetChats } from '../chats'
import type { SessionService } from '../session'
import { TookTooLong, inTime } from '../../web/inTime'
import { type Change, Queue, type Table } from './queue'
import { patiently } from './reach'

interface Rows {
  readonly companies: Company
  readonly customers: Customer
  readonly documents: DocumentRecord
  readonly items: SavedItem
  readonly expenses: Expense
  readonly shares: ShareEvent
}
type Row = { readonly id: string }

/** What a new draft has not got, and says so: the account gives it back that way, and every screen looks. */
const NO_NUMBER = { issuedReference: null, frozenLabels: null }

/** The rows with a change made to them. */
export function changed<T extends Row>(rows: readonly T[], { table, act, id, row }: Change): readonly T[] {
  if (act === 'remove') return rows.filter((each) => each.id !== id)
  if (act === 'create') return rows.some((each) => each.id === id) ? rows : [{ ...(table === 'documents' ? NO_NUMBER : {}), ...row, id } as unknown as T, ...rows]
  return rows.map((each) => (each.id !== id ? each : act === 'replace' ? ({ ...row, id } as unknown as T) : { ...each, ...row }))
}

/** What waited this long for the changes before it is told that nobody answers. */
const MOST_BEHIND_MS = 45_000
const isContext = (value: unknown): value is MutationContext => typeof (value as MutationContext | undefined)?.idempotencyKey === 'string'

export function near(under: Repositories, kept: Kept, storage?: Storage): Repositories {
  const queue = new Queue(send, storage)
  let opening: Promise<void> = Promise.resolve()
  const known = new Map<string, Row>()
  const mine = new Set<string>()
  let items: SavedItem[] | null = null
  const know = <T extends Row>(table: Table, row: T): T => {
    known.set(`${table}/${row.id}`, row)
    return row
  }
  const held = <K extends Table>(table: K, id: string): Rows[K] | undefined => known.get(`${table}/${id}`) as Rows[K] | undefined

  async function send({ table, act, id, key, row }: Change): Promise<unknown> {
    const ctx: MutationContext = { idempotencyKey: key, id }
    const as = <T,>(): T => row as T
    switch (`${table}/${act}` as const) {
      case 'companies/update':
        return under.companies.update(id, as(), ctx)
      case 'customers/create':
        return under.customers.create(as(), ctx)
      case 'customers/update':
        return under.customers.update(id, as(), ctx)
      case 'documents/create':
        return under.documents.createDraft(as(), ctx)
      case 'documents/update':
        return under.documents.updateDraft(id, as(), ctx)
      case 'documents/remove':
        return under.documents.discardDraft(id, ctx)
      case 'items/remove':
        return under.items.remove(id, ctx)
      case 'expenses/create':
        return under.expenses.create(as(), ctx)
      case 'expenses/replace':
        return under.expenses.replace(as(), ctx)
      case 'expenses/remove':
        return under.expenses.remove(id, ctx)
      case 'shares/create':
        return under.shares.record(as(), ctx)
      default:
        throw new Error(`Nothing sends ${act} to ${table}.`)
    }
  }

  /** Reads what the account has, with whatever has not reached it yet. */
  const read = async <K extends Table>(table: K, work: () => Promise<readonly Rows[K][]>, isWanted: (row: Rows[K]) => boolean = () => true): Promise<Rows[K][]> => {
    const asked = Date.now()
    const rows = await patiently(work, 3)
    const all = queue.since(asked, table).reduce<readonly Rows[K][]>((so, change) => changed(so, change), rows)
    return all.filter(isWanted).map((row) => know(table, row))
  }
  const one = async <K extends Table>(table: K, id: string, work: () => Promise<Rows[K] | null>): Promise<Rows[K] | null> =>
    (await read(table, async () => [await work()].flatMap((row) => row ?? []), (row) => row.id === id))[0] ?? null

  /** A list with pictures in it: only what is not on this device is asked for. */
  const thrifty = <T extends Row>(part: string, news: ((company: string, known: ReadonlyMap<string, string>) => Promise<News<T>>) | undefined, list: (company: string) => Promise<T[]>) => {
    let here: { readonly company: string; readonly rows: ReadonlyMap<string, readonly [mark: string, row: T]> } | null = null
    return async (company: string): Promise<T[]> => {
      if (news === undefined) return list(company)
      if (here?.company !== company) here = { company, rows: new Map(((await kept.last(company))?.parts[part] as [string, readonly [string, T]][] | undefined) ?? []) }
      const { rows } = here
      const { all, fresh } = await patiently(() => news(company, new Map([...rows].map(([id, [mark]]) => [id, mark]))), 3)
      const found = new Map(fresh.map((row) => [row.id, row]))
      const now = all.flatMap(([id, mark]) => {
        const row = found.get(id) ?? rows.get(id)?.[1]
        return row === undefined ? [] : [[id, [mark, row]] as const]
      })
      here = { company, rows: new Map(now) }
      if (fresh.length > 0 || now.length !== rows.size) void kept.put(company, { [part]: now })
      return now.map(([, [, row]]) => row)
    }
  }

  /** Shown now and sent behind, or sent the ordinary way when it cannot be. */
  const soon = async <T,>(change: Omit<Change, 'key'>, ctx: MutationContext, shown: () => T, work: () => Promise<T>): Promise<T> =>
{
    mine.add(change.id)
    return queue.add({ ...change, key: ctx.idempotencyKey }) ? shown() : work()
  }

  /** After whatever waits, and asked again when nobody answered. */
  const sure = async <T,>(work: () => Promise<T>, id?: unknown): Promise<T> => {
    const refused = queue.standing().failed.length
    if (queue.standing().pending > 0) {
      await inTime(queue.empty(), MOST_BEHIND_MS).catch((cause: unknown) => {
        throw cause instanceof TookTooLong ? new Error('Could not reach your account: the connection timed out.') : cause
      })
    }
    // Nothing is made final over a change to it that was not kept.
    const { failed } = queue.standing()
    if (failed.length > refused || failed.some(({ change }) => change.id === id)) throw new Error('An earlier change was not accepted.')
    return patiently(work)
  }
  const patient = <T extends object>(group: T): T =>
    new Proxy(group, {
      get(target, name, receiver) {
        const method: unknown = Reflect.get(target, name, receiver)
        if (typeof method !== 'function') return method
        return (...given: unknown[]): unknown => {
          const work = () => method.apply(target, given) as Promise<unknown>
          return isContext(given.at(-1)) ? sure(work, given[0]).then((row) => (group === (under.documents as unknown) && row !== undefined ? know('documents', row as DocumentRecord) : row)) : patiently(work, 3)
        }
      },
    })
  const all = Object.fromEntries(Object.entries(under).map(([name, group]) => [name, typeof group === 'object' && group !== null ? patient(group as object) : group])) as unknown as Repositories
  /** A field with nothing in it is not on the record at all, as the server would give it back. */
  const update = <K extends 'customers' | 'documents' | 'companies'>(table: K, id: string, patch: object): Rows[K] =>
    know(table, Object.fromEntries(Object.entries({ ...held(table, id), ...patch }).filter(([name, value]) => value !== undefined && (value !== null || name === 'issuedReference' || name === 'frozenLabels'))) as unknown as Rows[K])

  /** The copy kept here, with whatever was changed since and has not reached the account: that is only here. */
  const lastWith = async (company: string): Promise<Last | null> => {
    const [last] = await Promise.all([kept.last(company), opening])
    if (last === null) return null
    const parts: Record<string, unknown> = { ...last.parts }
    for (const table of ['customers', 'documents', 'items', 'expenses', 'shares'] as const) {
      const rows = parts[table] as readonly Row[] | undefined
      if (rows !== undefined) parts[table] = queue.since(Date.now(), table).reduce<readonly Row[]>((so, change) => changed(so, change), rows).map((row) => know(table, row as never))
    }
    const business = parts['company'] as Company | null | undefined
    if (business != null) parts['company'] = know('companies', queue.since(Date.now(), 'companies').reduce<readonly Company[]>((so, change) => changed(so, change), [business])[0] ?? business)
    return { ...last, parts }
  }

  return {
    ...all,
    kept: { ...kept, last: lastWith },
    waiting: {
      open: (company) => void (opening = queue.open(company)),
      close: () => queue.close(),
      standing: queue.standing,
      subscribe: queue.subscribe,
      retry: () => queue.retry(),
      drop: () => queue.drop(),
      empty: () => queue.empty(),
      isMine: (id) => mine.has(id),
    },
    requests: { ...all.requests, list: thrifty<RequestRecord>('near.requests', under.requests.news, (company) => under.requests.list(company)) },
    assets: { ...all.assets, listDrawn: thrifty<AssetRecord>('near.assets', under.assets.news, (company) => under.assets.listDrawn(company)) },
    companies: {
      get: (id) => one('companies', id, () => under.companies.get(id)),
      update: (id, patch, ctx) => {
        const work = () => sure(() => under.companies.update(id, patch, ctx))
        return held('companies', id) === undefined ? work() : soon({ table: 'companies', act: 'update', id, row: patch }, ctx, () => update('companies', id, patch), work)
      },
    },
    customers: {
      ...all.customers,
      remove: all.customers.remove,
      search: (company, query) => under.customers.search(company, query),
      list: (company) => read('customers', () => under.customers.list(company)),
      get: (company, id) => one('customers', id, () => under.customers.get(company, id)),
      create: async (customer, ctx) => {
        const { id } = ctx
        const work = async () => know('customers', await sure(() => under.customers.create(customer, ctx)))
        return id === undefined ? work() : soon({ table: 'customers', act: 'create', id, row: customer }, ctx, () => know('customers', { ...customer, id }), work)
      },
      update: (id, patch, ctx) => {
        const work = async () => know('customers', await sure(() => under.customers.update(id, patch, ctx)))
        return held('customers', id) === undefined ? work() : soon({ table: 'customers', act: 'update', id, row: patch }, ctx, () => update('customers', id, patch), work)
      },
    },
    documents: {
      search: all.documents.search,
      issue: all.documents.issue,
      noteDelivery: all.documents.noteDelivery,
      setNothingToDeliver: all.documents.setNothingToDeliver,
      transition: all.documents.transition,
      attachDeliveryPhoto: all.documents.attachDeliveryPhoto,
      signDelivery: all.documents.signDelivery,
      listByType: (company, type) => read('documents', () => under.documents.listByType(company, type), (row) => row.type === type),
      get: (company, id) => one('documents', id, () => under.documents.get(company, id)),
      createDraft: async (draft, ctx) => {
        const { id } = ctx
        const work = async () => know('documents', await sure(() => under.documents.createDraft(draft, ctx)))
        return id === undefined ? work() : soon({ table: 'documents', act: 'create', id, row: draft }, ctx, () => know('documents', { ...NO_NUMBER, ...draft, id }), work)
      },
      updateDraft: (id, patch, ctx) => {
        const work = async () => know('documents', await sure(() => under.documents.updateDraft(id, patch, ctx)))
        const now = held('documents', id)
        // What is issued is refused by the server, and has to be seen to be.
        return now === undefined || !isDraft(now.status) ? work() : soon({ table: 'documents', act: 'update', id, row: patch }, ctx, () => update('documents', id, patch), work)
      },
      discardDraft: (id, ctx) => {
        const work = () => sure(() => under.documents.discardDraft(id, ctx))
        const now = held('documents', id)
        return now === undefined || !isDraft(now.status) ? work() : soon({ table: 'documents', act: 'remove', id }, ctx, () => undefined, work)
      },
    },
    items: {
      remember: async (item, ctx) => {
        const held = await all.items.remember(item, ctx)
        items = items === null ? null : [held, ...items.filter(({ id }) => id !== held.id)]
        return held
      },
      // From the list this page has read: a letter typed is not a question to a server.
      suggest: async (company, prefix) => {
        const wanted = prefix.trim().toLocaleLowerCase()
        if (items === null) return patiently(() => under.items.suggest(company, prefix), 3)
        return wanted === '' ? [] : items.filter(({ name }) => name.toLocaleLowerCase().startsWith(wanted))
      },
      list: async (company) => (items = await read('items', () => under.items.list(company))),
      remove: (id, ctx) => soon({ table: 'items', act: 'remove', id }, ctx, () => undefined, () => sure(() => under.items.remove(id, ctx))),
    },
    shares: {
      ...all.shares,
      list: (company) => read('shares', () => under.shares.list(company)),
      record: async (event, ctx) => {
        const { id } = ctx
        const work = () => sure(() => under.shares.record(event, ctx))
        return id === undefined ? work() : soon({ table: 'shares', act: 'create', id, row: event }, ctx, () => ({ ...event, id }), work)
      },
    },
    expenses: {
      list: (company) => read('expenses', () => under.expenses.list(company)),
      create: async (expense, ctx) => {
        const { id } = ctx
        const work = () => sure(() => under.expenses.create(expense, ctx))
        return id === undefined ? work() : soon({ table: 'expenses', act: 'create', id, row: expense }, ctx, () => ({ ...expense, id }), work)
      },
      replace: (expense, ctx) => soon({ table: 'expenses', act: 'replace', id: expense.id, row: expense }, ctx, () => expense, () => sure(() => under.expenses.replace(expense, ctx))),
      remove: (id, ctx) => soon({ table: 'expenses', act: 'remove', id }, ctx, () => undefined, () => sure(() => under.expenses.remove(id, ctx))),
    },
  }
}

/** How long signing out waits for what has not reached the account. */
const LAST_CHANCE_MS = 8_000

/** Signed out, by themselves or by the server: no copy of the records stays behind. */
export function leavingNothing(session: SessionService, { waiting, kept }: Repositories): SessionService {
  return {
    ...session,
    async current() {
      const stage = await session.current()
      if (stage.kind === 'signed_out') await Promise.all([kept?.clear(), forgetChats()])
      return stage
    },
    async signOut() {
      if ((waiting?.standing().pending ?? 0) > 0) await inTime(waiting?.empty() ?? Promise.resolve(), LAST_CHANCE_MS).catch(() => undefined)
      await session.signOut()
      await Promise.all([kept?.clear(), forgetChats()])
    },
  }
}
