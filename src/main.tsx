/**
 * The composition root.
 *
 * The one place that reads the environment. It decides nothing else: `App`
 * takes a LOADER rather than a backend, so nothing below here — and no test —
 * has to know that `import.meta.env` exists, and nothing is fetched until a
 * route needs it.
 *
 * `createBackend` decides account-or-local from configuration alone (§R: "a
 * local demo is never passed off as an account"). With no project configured
 * the records live in this browser, and the screen says so.
 *
 * The demo store is loaded on demand too. That one is for tidiness rather than
 * for bytes — it is a few kilobytes against the Supabase client's 59 — and it
 * is NOT what keeps sample records out of an account build. Nothing needs to:
 * `devState` builds an empty company, and the sample PREVIEW
 * (`features/onboarding/sampleData`) is a real §R feature that every account
 * has, shown rather than seeded so its money never enters a real one.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App'
import { settled } from './app/later'
import { createBackend, type Backend } from './data/backend'
import { keepOffline, listenForNewer } from './web/offline'

const root = document.getElementById('root')
if (root === null) throw new Error('Missing #root')

const env = import.meta.env as unknown as Record<string, string | undefined>

/**
 * Records with nowhere online to go: SQLite, in this browser's own storage.
 *
 * `VITE_SHOWCASE=1` is asked FIRST. Its twenty sample documents exist to be
 * looked at, so they live in memory and the banner says they are cleared.
 * `createBackend` only calls this when no project is configured, so they can
 * never land in anybody's ledger (§R).
 */
const loadLocalStore = async (takeOver: boolean) => {
  if (env.VITE_SHOWCASE !== '1') {
    const { openLocalRecords } = await import('./data/sqlite/local')
    const records = await openLocalRecords(takeOver)
    if (records !== null) return { ...records, durable: true }
  }

  const [{ DEV_COMPANY_ID, devState }, { createMemoryRepositories }] = await Promise.all([
    import('./app/seed'),
    import('./data/repositories'),
  ])
  return {
    companyId: DEV_COMPANY_ID,
    repositories: createMemoryRepositories(devState(DEV_COMPANY_ID)),
    // In memory, in a tab: closing it really does clear everything.
    durable: false,
  }
}

const loadBackend = (takeOver = false): Promise<Backend> =>
  createBackend(env, () => loadLocalStore(takeOver))

createRoot(root).render(
  <StrictMode>
    <App loadBackend={loadBackend} />
  </StrictMode>,
)

// Not in development, where a kept copy is a stale one, nor in the demo.
if (import.meta.env.PROD && env.VITE_SHOWCASE !== '1') {
  listenForNewer()
  // Behind the first screen, not beside it: this fetches the whole app again
  // to keep, over the same thin line. A sign-in or a customer's link has no
  // screens to follow, so it does not wait for ever.
  void Promise.race([settled, new Promise((done) => setTimeout(done, 30_000))]).then(keepOffline)
}
