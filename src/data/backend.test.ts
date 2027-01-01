/**
 * Which backend a build runs on (§R).
 *
 * The rule under test is one line of §R — "a local demo is never passed off as
 * an account" — and it decides more than it looks like it does.
 */

import { describe, expect, it } from 'vitest'

import { createBackend, isConfigured } from './backend'
import { createMemoryRepositories } from './repositories'
import { emptyState } from './repositories'

const demo = async () => ({
  companyId: 'co_demo',
  repositories: createMemoryRepositories(emptyState()),
  // In memory, like a browser tab: closing it clears everything.
  durable: false,
})

// A JWT-shaped anon key. `createBrowserClient` refuses a service-role one, and
// that refusal is what must not be softened into a demo.
const jwt = (payload: object) =>
  `${btoa(JSON.stringify({ alg: 'HS256' }))}.${btoa(JSON.stringify(payload))}.sig`

const ANON = jwt({ role: 'anon' })
const SERVICE = jwt({ role: 'service_role' })

describe('Configuration, and only configuration, chooses the backend', () => {
  it('runs the demo when no project is configured', async () => {
    const backend = await createBackend({}, demo)
    expect(backend.kind).toBe('demo')
  })

  /**
   * "Demo" means NO ACCOUNT, and says nothing about whether records are kept
   * — the store decides that. The two were conflated, so an installed app
   * warned that work was "cleared when you close the tab" while the encrypted
   * SQLite store underneath it kept everything.
   */
  it('carries the store’s own answer about whether records are kept', async () => {
    const ephemeral = await createBackend({}, demo)
    expect(ephemeral.kind === 'demo' && ephemeral.durable).toBe(false)

    const kept = await createBackend({}, async () => ({ ...(await demo()), durable: true }))
    expect(kept.kind === 'demo' && kept.durable).toBe(true)
  })

  it('runs on the account when one is', async () => {
    const backend = await createBackend(
      { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: ANON },
      demo,
    )
    expect(backend.kind).toBe('account')
  })

  it('treats half a configuration as none, rather than as a broken account', () => {
    for (const env of [
      { VITE_SUPABASE_URL: 'https://project.supabase.co' },
      { VITE_SUPABASE_ANON_KEY: ANON },
      { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: ANON },
      { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: '' },
    ]) {
      expect(isConfigured(env), JSON.stringify(env)).toBe(false)
    }
  })
})

describe('A broken account is never softened into a demo (§R)', () => {
  it('rejects rather than falling back when the anon key is a service-role key', async () => {
    // It would ship BYPASSRLS to every browser. Falling back to the demo would
    // hide a total compromise behind a working-looking app.
    await expect(
      createBackend(
        { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: SERVICE },
        demo,
      ),
    ).rejects.toThrow(/service-role/i)
  })

  it('never calls the demo seed on an account build', async () => {
    let seeded = false
    await createBackend(
      { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: ANON },
      async () => {
        seeded = true
        return demo()
      },
    )
    // Sample records must not exist in an account build at all — §R: the
    // prototype's seeded money never enters a real account.
    expect(seeded).toBe(false)
  })
})

describe('What each backend hands over', () => {
  it('gives the demo a company id, because nobody signs in', async () => {
    const backend = await createBackend({}, demo)
    expect(backend.kind === 'demo' && backend.companyId).toBe('co_demo')
  })

  it('gives the account a session instead, because the company is not known yet', async () => {
    const backend = await createBackend(
      { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: ANON },
      demo,
    )
    expect(backend.kind === 'account' && typeof backend.session.current).toBe('function')
    // No company id on this branch at all: there is nothing truthful to put
    // there until somebody signs in.
    expect('companyId' in backend).toBe(false)
  })

  it('hands over the same repositories either way, and who is in the business with an account', async () => {
    for (const [backend, people] of [
      [await createBackend({}, demo), []] as const,
      [await createBackend(
        { VITE_SUPABASE_URL: 'https://project.supabase.co', VITE_SUPABASE_ANON_KEY: ANON },
        demo,
      ), ['people']] as const,
    ]) {
      expect(Object.keys(backend.repositories)
          .filter((key) => key !== 'publicPages' && key !== 'putBack' && key !== 'kept' && key !== 'waiting')
          .sort()).toEqual([
        'account',
        'assets',
        'bin',
        'companies',
        'credits',
        'customers',
        'documents',
        'expenses',
        'items',
        'linkTokens',
        'payments',
        ...people,
        'recurrences',
        'requests',
        'shares',
      ])
    }
  })

  /** An account's records come back by signing in; a file would make a second set. */
  it('puts a backup back only where the records are this browser’s', async () => {
    const url = 'https://project.supabase.co'
    expect((await createBackend({}, demo)).repositories.putBack).toBeDefined()
    const account = await createBackend({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: ANON }, demo)
    expect(account.repositories.putBack).toBeUndefined()
  })
})
