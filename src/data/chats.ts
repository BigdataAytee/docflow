/**
 * THE CHATS GONE BACK TO, on this device and nowhere else (owner, 30 Dec 2026).
 * The list is kept apart from the chats themselves, so that showing it reads
 * none of them. A browser that keeps nothing has no list, and all else is as it was.
 */
export const CHATS_DB = 'docflow-chats'
export const MOST_CHATS = 30
const [LIST, WHOLE] = ['list', 'whole'] as const

/** What the list says of one. */
export interface ChatLine {
  readonly id: string
  readonly companyId: string
  readonly at: string
  /** What was worked on in it: a number, and whose. */
  readonly about?: string
  /** The first thing said. */
  readonly said: string
}

const asked = <T,>(request: IDBRequest<T>): Promise<T> =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => failed(request.error)
  })
let db: Promise<IDBDatabase> | null = null
const opened = (): Promise<IDBDatabase> => {
  const request = indexedDB.open(CHATS_DB, 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(LIST, { keyPath: 'id' })
    request.result.createObjectStore(WHOLE)
  }
  return asked(request)
}
async function quietly<T>(work: (stores: { list: IDBObjectStore; whole: IDBObjectStore }) => Promise<T>, mode: IDBTransactionMode, otherwise: T): Promise<T> {
  if (typeof indexedDB === 'undefined') return otherwise
  try {
    db ??= opened()
    const open = (await db).transaction([LIST, WHOLE], mode)
    return await work({ list: open.objectStore(LIST), whole: open.objectStore(WHOLE) })
  } catch (cause) {
    db = null
    console.warn('No chat was kept on this device:', cause)
    return otherwise
  }
}
const newest = (a: ChatLine, b: ChatLine): number => b.at.localeCompare(a.at)

/** This business's own, the last first. */
export const chatLines = (companyId: string): Promise<readonly ChatLine[]> =>
  quietly(async ({ list }) => ((await asked(list.getAll())) as ChatLine[]).filter((line) => line.companyId === companyId).sort(newest), 'readonly', [])
export const wholeChat = (id: string): Promise<unknown> => quietly(({ whole }) => asked(whole.get(id)) as Promise<unknown>, 'readonly', undefined)
/** Past the most that are kept, the oldest goes. */
export const putChat = (line: ChatLine, chat: unknown): Promise<void> =>
  quietly(
    async ({ list, whole }) => {
      await Promise.all([asked(list.put(line)), asked(whole.put(chat, line.id))])
      const old = ((await asked(list.getAll())) as ChatLine[]).sort(newest).slice(MOST_CHATS)
      await Promise.all(old.flatMap(({ id }) => [asked(list.delete(id)), asked(whole.delete(id))]))
    },
    'readwrite',
    undefined,
  )
/** Signed out: what was said is not for whoever is next. */
export const forgetChats = (): Promise<void> => quietly(async ({ list, whole }) => void (await Promise.all([asked(list.clear()), asked(whole.clear())])), 'readwrite', undefined)
