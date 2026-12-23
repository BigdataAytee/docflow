/**
 * The records kept on this device, with no account (§R, §M).
 *
 * `null` when the browser has nowhere durable to put them; the caller then
 * says so out loud rather than letting somebody type into a page that forgets.
 */

import { regionProfile } from '../../features/settings/region'
import type { Repositories } from '../repositories'
import type { SqlDriver } from './driver'

/** The single company this browser holds until sign-in replaces it (§R). */
export const LOCAL_COMPANY_ID = 'co_local'

export interface LocalRecords {
  readonly companyId: string
  readonly repositories: Repositories
  readonly onTaken: (listener: () => void) => void
}

/** §R: the row must exist before any screen reads a currency off it. */
export async function seedCompany(driver: SqlDriver, region = 'NG'): Promise<void> {
  await driver.transaction((tx) =>
    tx.run(
      `insert or ignore into companies (id, name, locale_region, locale_language, currency, name_style, logo_size)
       values (?, '', ?, 'en', ?, 'classic', 'M')`,
      [LOCAL_COMPANY_ID, region, regionProfile(region).currency],
    ),
  )
}

export async function openLocalRecords(takeOver: boolean): Promise<LocalRecords | null> {
  const [{ openBrowserStore, askToKeep }, { createSqliteRepositories }] = await Promise.all([
    import('./browser'),
    import('./repositories'),
  ])
  const store = await openBrowserStore({ takeOver })
  if (store === null) return null
  await seedCompany(store.driver)
  return {
    companyId: LOCAL_COMPANY_ID,
    repositories: createSqliteRepositories({
      ...store.driver,
      transaction: (body) => {
        askToKeep()
        return store.driver.transaction(body)
      },
    }),
    onTaken: store.onTaken,
  }
}
