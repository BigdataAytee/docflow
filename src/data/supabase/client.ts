/**
 * The Supabase client (§C, §Q Phase 1).
 *
 * Only `src/data/*` may import this — UI goes through `src/data/repositories`
 * (CLAUDE.md; the no-restricted-imports rule enforces it).
 *
 * The anon key is a public client key: its authority comes entirely from RLS,
 * which is why §P puts RLS on every table and why FORCE matters. The
 * service-role key holds BYPASSRLS and must never be VITE_-prefixed, never
 * bundled, never logged — see TODO(Phase 7) in 0006_rls.sql.
 */

import { type SupabaseClient, createClient } from '@supabase/supabase-js'

export class SupabaseConfigError extends Error {}

export interface SupabaseConfig {
  readonly url: string
  readonly anonKey: string
}

export function readConfig(env: Record<string, string | undefined>): SupabaseConfig {
  const url = env.VITE_SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY
  if (url === undefined || url === '' || anonKey === undefined || anonKey === '') {
    throw new SupabaseConfigError(
      'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set. They live in .env, which is gitignored.',
    )
  }
  return { url, anonKey }
}

/**
 * A key is service-role if its JWT payload says so. Used to refuse one at the
 * client boundary: a mis-pasted service key in VITE_SUPABASE_ANON_KEY would
 * ship BYPASSRLS to every browser, and nothing else would notice.
 */
export function isServiceRoleKey(key: string): boolean {
  // The newer kind is not a token; it says so on the front.
  if (key.startsWith('sb_secret_')) return true
  const payload = key.split('.')[1]
  if (payload === undefined) return false
  try {
    // `atob`, because this has to work in a browser. It used Node's `Buffer`,
    // which a browser has not got, so there it never refused anything.
    const decoded: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return (
      typeof decoded === 'object' &&
      decoded !== null &&
      (decoded as { role?: unknown }).role === 'service_role'
    )
  } catch {
    return false
  }
}

/**
 * A request nobody answers is given up on, and ended: left open, it could still
 * arrive after the one sent in its place. A picture going up is given longer.
 */
const answered: typeof fetch = (input, init) => {
  const isFile = String(input instanceof Request ? input.url : input).includes('/storage/')
  const signal = init?.signal ?? (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout?.(isFile ? 120_000 : 30_000)
  return fetch(input, signal === undefined ? init : { ...init, signal })
}

export function createBrowserClient(config: SupabaseConfig): SupabaseClient {
  if (isServiceRoleKey(config.anonKey)) {
    throw new SupabaseConfigError(
      'That is a service-role key, not an anon key. It bypasses RLS and must never reach a browser bundle.',
    )
  }

  return createClient(config.url, config.anonKey, {
    global: { fetch: answered },
    auth: {
      // §Q Phase 1: sessions tolerant of long offline gaps. Supabase refresh
      // tokens do not expire while they keep being used; persisting the
      // session and refreshing it is what carries a user past 30 days.
      persistSession: true,
      autoRefreshToken: true,
      // `session.ts` reads the address itself. Left to the library, a link that
      // had expired or was opened in another browser failed without a word.
      detectSessionInUrl: false,
      flowType: 'pkce',
      storageKey: 'docflow.auth',
    },
  })
}
