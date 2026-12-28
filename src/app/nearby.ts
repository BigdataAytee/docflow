/** What the store does with an account behind a poor connection: the kept copy, and what is waiting. */
import { useEffect, useRef, useSyncExternalStore } from 'react'

import type { Repositories, Standing } from '../data/repositories'
import { useCompany } from './context'
import { type AppData, type Part, useAppData } from './store'

const NOTHING: Standing = { pending: 0, failed: [] }
const never = (): (() => void) => () => undefined
const none = (): Standing => NOTHING

/** What is on the screen and not in the account yet. */
export function useWaiting(): Standing {
  const { waiting } = useCompany().repositories
  return useSyncExternalStore(waiting?.subscribe ?? never, waiting?.standing ?? none)
}

/** Longer than a person's next change usually takes, so that one copy is written and not five. */
const SETTLES_MS = 1_000

/** Keeps the last of every part on the device. Only what was read, or changed since: never a gap. */
export function useKeeping({ kept }: Repositories, companyId: string, data: AppData, parts: readonly Part[]): void {
  const wrote = useRef<Partial<Record<Part, unknown>>>({})
  useEffect(() => {
    if (kept === undefined || data.loading || data.asOf !== null) return
    const soon = setTimeout(() => {
      const news = parts.filter((part) => wrote.current[part] !== data[part] && !data.missing.includes(part))
      if (news.length === 0) return
      wrote.current = { ...wrote.current, ...Object.fromEntries(news.map((part) => [part, data[part]])) }
      void kept.put(companyId, Object.fromEntries(news.map((part) => [part, data[part]])))
    }, SETTLES_MS)
    return () => clearTimeout(soon)
  }, [kept, companyId, data, parts])
}

const PART_OF: Readonly<Record<string, Part>> = { companies: 'company', customers: 'customers', documents: 'documents', items: 'items', expenses: 'expenses', shares: 'shares' }

export const partOf = (table: string): Part => PART_OF[table] ?? 'documents'

/** Sends what waits while a business is open, and reads again what the account would not take. */
export function useSending({ waiting }: Repositories, companyId: string, read: (parts: readonly Part[]) => Promise<void>): void {
  useEffect(() => {
    if (waiting === undefined) return
    let { failed } = waiting.standing()
    const stop = waiting.subscribe(() => {
      const now = waiting.standing().failed
      if (now === failed) return
      const touched = new Set([...failed, ...now].filter((each) => !(failed.includes(each) && now.includes(each))).flatMap(({ change }) => PART_OF[change.table] ?? []))
      failed = now
      if (touched.size > 0) void read([...touched])
    })
    waiting.open(companyId)
    return () => {
      stop()
      waiting.close()
    }
  }, [waiting, companyId, read])
}

/**
 * What is on the screen is the copy kept here and the account is still being
 * asked: something not on it may be there, and something on it may have changed.
 */
export function useStillReading(id?: string): boolean {
  const { repositories } = useCompany()
  const { asOf, unreached } = useAppData()
  return asOf !== null && !unreached && (id === undefined || repositories.waiting?.isMine(id) !== true)
}
