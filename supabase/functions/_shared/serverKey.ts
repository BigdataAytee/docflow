/**
 * The key a function reaches the database with. Supabase puts it there.
 *
 * It is retiring the one long-lived key for a set of named ones, as JSON
 * in `SUPABASE_SECRET_KEYS`. The new one is used where there is one, so a
 * project whose old keys were switched off still works.
 */
export function serverKey(named: string | undefined, old: string | undefined): string {
  try {
    const key = (JSON.parse(named ?? '{}') as { default?: unknown } | null)?.default
    if (typeof key === 'string' && key !== '') return key
  } catch {
    // Not in the shape it is written down as: the old key, while there is one.
  }
  return old ?? ''
}
