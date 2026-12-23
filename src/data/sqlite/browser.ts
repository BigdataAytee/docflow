/**
 * Opening the records kept in this browser (§M, Rule #2).
 *
 * The same SQLite, the same schema and the same repositories the phone build
 * ran, over `store.worker.ts`. A record that has been shown as saved is on
 * disk: the worker's write returns after the file has it.
 *
 * NOT ENCRYPTED, unlike the phone build it replaces. A browser has nowhere to
 * keep a key that the page itself could not read, so encrypting here would be
 * a lock with the key taped to it. What protects the file is that only this
 * site can open it, and the device's own lock.
 */

import { StoreBusyError } from '../busy'
import type { SqlDriver, SqlRow } from './driver'
import { driverOver } from './engine'
import { migrate } from './migrate'
import type { Opened, Request } from './store.worker'

const CHANNEL = 'docflow-records'
/** Long enough for a reload to let go of the last page's lock. */
const SETTLE_MS = 1_500
const TAKE_OVER_MS = 8_000

export interface BrowserStore {
  readonly driver: SqlDriver
  /** Called once if another tab takes the records over. */
  onTaken(listener: () => void): void
}

/** `null` when this browser has nowhere durable to put a file. */
export async function openBrowserStore({ takeOver = false } = {}): Promise<BrowserStore | null> {
  if (typeof Worker === 'undefined') return null
  const worker = new Worker(new URL('./store.worker.ts', import.meta.url), { type: 'module' })
  let next = 0
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (cause: Error) => void }>()
  const fail = (cause: Error): void => {
    for (const each of waiting.values()) each.reject(cause)
    waiting.clear()
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
    const caller = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.error === undefined) caller?.resolve(data.value)
    else caller?.reject(new Error(data.error))
  }
  worker.onerror = (event) => fail(new Error(event.message || 'The records could not be opened.'))

  type Body<R> = R extends { id: number } ? Omit<R, 'id'> : never
  const send = <T,>(body: Body<Request>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      next += 1
      waiting.set(next, { resolve: resolve as (value: unknown) => void, reject })
      worker.postMessage({ id: next, ...body })
    })

  const channel = new BroadcastChannel(CHANNEL)
  if (takeOver) channel.postMessage('take-over')

  let opened: Opened
  try {
    opened = await send<Opened>({ op: 'open', waitMs: takeOver ? TAKE_OVER_MS : SETTLE_MS })
  } catch (cause) {
    worker.terminate()
    channel.close()
    throw cause
  }
  if (opened !== 'open') {
    worker.terminate()
    channel.close()
    if (opened === 'busy') throw new StoreBusyError('The records are open in another tab.')
    return null
  }

  const driver = driverOver(
    (sql, params) => send<SqlRow[]>({ op: 'ask', sql, params }),
    async () => {
      await send({ op: 'close' })
      channel.close()
      worker.terminate()
      fail(new Error('The records were closed.'))
    },
  )

  let taken: (() => void) | null = null
  channel.onmessage = () => {
    // Told first, so nothing can be typed into a page about to stop saving.
    taken?.()
    void driver.close()
  }

  try {
    await migrate(driver)
  } catch (cause) {
    await driver.close()
    throw cause
  }
  return { driver, onTaken: (listener) => (taken = listener) }
}

/**
 * Asks the browser not to clear the records to make room.
 *
 * On the first thing somebody saves rather than on arrival: one browser puts
 * this to the person as a question, and a question before there is anything to
 * keep would be asked of nobody.
 */
let asked = false
export function askToKeep(): void {
  if (asked) return
  asked = true
  void navigator.storage?.persist?.().catch(() => undefined)
}
