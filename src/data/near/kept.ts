/**
 * THE RECORDS AS THEY WERE LAST READ, kept on the device so that the app opens
 * on them at once and asks the account behind them (owner, 28 Dec 2026). Never
 * the truth: whatever is read replaces it, and signing out removes it.
 */
import type { Kept } from '../repositories'

export const KEPT_DB = 'docflow-last'
const STORE = 'parts'

const asked = <T,>(request: IDBRequest<T>): Promise<T> =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => failed(request.error)
  })
const opened = (): Promise<IDBDatabase> => {
  const request = indexedDB.open(KEPT_DB, 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  return asked(request)
}

/** A browser that keeps nothing (a private window) only opens a little slower. */
export function onDevice(): Kept {
  let db: Promise<IDBDatabase> | null = null
  const table = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => {
    db ??= opened()
    return (await db).transaction(STORE, mode).objectStore(STORE)
  }
  const quietly = async <T,>(work: () => Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await work()
    } catch (cause) {
      console.warn('Nothing was kept on this device:', cause)
      return otherwise
    }
  }
  return {
    last: (company) =>
      quietly(async () => {
        const range = IDBKeyRange.bound(`${company}/`, `${company}/\uffff`)
        const store = await table('readonly')
        const [keys, rows] = await Promise.all([asked(store.getAllKeys(range)), asked(store.getAll(range) as IDBRequest<{ at: string; value: unknown }[]>)])
        if (rows.length === 0) return null
        return {
          at: rows.map(({ at }) => at).sort().at(-1) ?? '',
          parts: Object.fromEntries(keys.map((key, index) => [String(key).slice(company.length + 1), rows[index]?.value])),
        }
      }, null),
    put: (company, parts) =>
      quietly(async () => {
        const store = await table('readwrite')
        const at = new Date().toISOString()
        await Promise.all(Object.entries(parts).map(([part, value]) => asked(store.put({ at, value }, `${company}/${part}`))))
      }, undefined),
    clear: () =>
      quietly(async () => {
        await asked((await table('readwrite')).clear())
      }, undefined),
  }
}
