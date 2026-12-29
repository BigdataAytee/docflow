/**
 * Who is asking. Supabase is asked with the person's own token, so what comes
 * back is what its own rules let them see: the Worker holds no key that could
 * see more. Where the project is comes from the build (`tools/account.ts`).
 */
import type { Person } from './rules.ts'

export const ACCOUNT_FILE = '/account.json'
/** Somebody let go is let go within this. */
const KNOWN_MS = 60_000

interface Project {
  readonly url: string
  readonly key: string
}

/** One small question to the database, which is what keeps a quiet one from being put to sleep. */
export async function keptAwake(read: () => Promise<Response>, ask: typeof fetch = (...given) => fetch(...given)): Promise<boolean> {
  try {
    const { url, key } = (await (await read()).json()) as Partial<Project>
    if (typeof url !== 'string' || !url.startsWith('https://') || typeof key !== 'string') return false
    // Asked as nobody, so its own rules give back nothing. Asking is the point.
    const said = await ask(`${url}/rest/v1/companies?select=id&limit=1`, { headers: { apikey: key } })
    await said.body?.cancel()
    return said.ok
  } catch {
    return false
  }
}

/** Nobody, when it says so. The database being unwell is not somebody signed out. */
const refused = ({ status }: Response): null => {
  if (status >= 500 || status === 429) throw new Error(`the database answered ${status}`)
  return null
}

export function people(read: () => Promise<Response>, ask: typeof fetch = (...given) => fetch(...given), now: () => number = Date.now) {
  /**
   * What was found, and never the finding of it: Cloudflare lets nobody wait on what
   * another question began. One that crashed or was dropped left every question after
   * it on that machine refused, pictures and all (29 Dec 2026).
   */
  let project: Project | null = null
  const known = new Map<string, { readonly person: Person; readonly until: number }>()
  const where = async (): Promise<Project | null> => {
    try {
      const { url, key } = (await (await read()).json()) as Partial<Project>
      return typeof url === 'string' && url.startsWith('https://') && typeof key === 'string' ? { url, key } : null
    } catch {
      // The app itself is what an address with no file answers with.
      return null
    }
  }
  return async (token: string): Promise<Person | null | 'no_account'> => {
    const held = known.get(token)
    if (held !== undefined && held.until > now()) return held.person
    known.delete(token)
    const at = project ?? (await where())
    // One bad read of it is not remembered against everybody after.
    if (at === null) return 'no_account'
    project = at
    const headers = { apikey: at.key, authorization: `Bearer ${token}` }
    const user = await ask(`${at.url}/auth/v1/user`, { headers })
    if (!user.ok) return refused(user)
    const { id } = (await user.json()) as { id?: unknown }
    if (typeof id !== 'string') return null
    const rows = await ask(`${at.url}/rest/v1/users?select=company_id,role&id=eq.${encodeURIComponent(id)}`, { headers })
    if (!rows.ok) return refused(rows)
    const [row] = (await rows.json()) as { company_id?: unknown; role?: unknown }[]
    if (typeof row?.company_id !== 'string') return null
    // The business this was built for has no limit of ours. Said in the database, never by a name (0044).
    const mine = await ask(`${at.url}/rest/v1/companies?select=*&id=eq.${encodeURIComponent(row.company_id)}`, { headers })
    const [business] = mine.ok ? ((await mine.json()) as { letterhead?: unknown }[]) : []
    const person: Person = { user: id, company: row.company_id, owner: row.role === 'owner', ...(business?.letterhead === 'sikky' ? { unlimited: true } : {}) }
    if (known.size > 500) known.clear()
    known.set(token, { person, until: now() + KNOWN_MS })
    return person
  }
}
