/** Asks the app's own Worker something, as whoever is signed in. */
import type { SupabaseClient } from '@supabase/supabase-js'

import { events } from '../../../worker/live'

type Said<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string }

async function wholeOf<T>(body: ReadableStream<Uint8Array>, tell: (soFar: string) => void): Promise<Said<T>> {
  let soFar = ''
  for await (const each of events(body)) {
    const said = JSON.parse(each) as { readonly more?: unknown; readonly anew?: unknown; readonly ok?: boolean }
    // `more` is a word of the whole answer too, and there it is yes or no.
    if (said.ok !== undefined) return said as Said<T>
    soFar = typeof said.anew === 'string' ? said.anew : soFar + String(said.more)
    tell(soFar)
  }
  throw new Error('It was cut off.')
}

/** Fails with the reason it gave, or 'unreachable' when there was no answer from it at all. */
export async function askWorker<T>(
  client: SupabaseClient,
  path: '/api/assistant' | '/api/read',
  refuse: (reason: string) => Error,
  body?: object,
  signal?: AbortSignal,
  /** Hears the words as they are written. The answer is still the whole of it. */
  tell?: (soFar: string) => void,
): Promise<T> {
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (token === undefined) throw refuse('signed_out')
  let said: Said<T>
  try {
    const answer = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${token}`, ...(tell === undefined ? {} : { accept: 'text/event-stream' }), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal === undefined ? {} : { signal }),
    })
    // A host without the Worker answers with the app's own page, which is not this.
    said = tell !== undefined && answer.body !== null && (answer.headers.get('content-type') ?? '').startsWith('text/event-stream') ? await wholeOf<T>(answer.body, tell) : ((await answer.json()) as Said<T>)
  } catch {
    throw refuse('unreachable')
  }
  if (said.ok !== true) throw refuse(said.reason ?? 'unreachable')
  return said
}
