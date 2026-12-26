/** The picture reader, over the `read-picture` function. */
import type { SupabaseClient } from '@supabase/supabase-js'

import { NotReadOnline, type PictureReader, type ReadOnline, type ReadsUsed } from '../pictureReader'

type Said<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string }

export function createPictureReader(client: SupabaseClient): PictureReader {
  const call = async <T,>(options: { method: 'GET' | 'POST'; body?: Blob | { on: boolean }; signal?: AbortSignal }): Promise<T> => {
    const { data, error } = await client.functions.invoke<Said<T>>('read-picture', options)
    // Not deployed, no connection, or a sign-in that has run out.
    if (error !== null || data === null) throw new NotReadOnline('unreachable')
    if (!data.ok) throw new NotReadOnline(data.reason)
    return data
  }
  return {
    read: (body, signal) => call<ReadOnline>({ method: 'POST', body, signal }),
    used: () => call<ReadsUsed>({ method: 'GET' }),
    turn: (on) => call<ReadsUsed>({ method: 'POST', body: { on } }),
  }
}
