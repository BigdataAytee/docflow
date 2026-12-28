/** Asks the app's own Worker something, as whoever is signed in. */
import type { SupabaseClient } from '@supabase/supabase-js'

type Said<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string }

/** Fails with the reason it gave, or 'unreachable' when there was no answer from it at all. */
export async function askWorker<T>(
  client: SupabaseClient,
  path: '/api/assistant' | '/api/read',
  refuse: (reason: string) => Error,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (token === undefined) throw refuse('signed_out')
  let said: Said<T>
  try {
    const answer = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal === undefined ? {} : { signal }),
    })
    // A host without the Worker answers with the app's own page, which is not this.
    said = (await answer.json()) as Said<T>
  } catch {
    throw refuse('unreachable')
  }
  if (said.ok !== true) throw refuse(said.reason ?? 'unreachable')
  return said
}
