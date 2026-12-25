/** The assistant over the `assistant` edge function, which holds the key. */
import type { SupabaseClient } from '@supabase/supabase-js'

import { NoAnswer, type Assistant, type AssistantAnswer, type AssistantDid, type AssistantStanding } from '../assistant'

type Said<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string }

const LATEST = 50

export function createAssistant(client: SupabaseClient): Assistant {
  const call = async <T,>(options: { method: 'GET' | 'POST'; body?: Record<string, unknown>; signal?: AbortSignal }): Promise<T> => {
    const { data, error } = await client.functions.invoke<Said<T>>('assistant', options)
    // Not deployed, no connection, or a sign-in that has run out.
    if (error !== null || data === null) throw new NoAnswer('unreachable')
    if (!data.ok) throw new NoAnswer(data.reason)
    return data
  }
  return {
    ask: (messages, signal) => call<AssistantAnswer>({ method: 'POST', body: { messages }, signal }),
    standing: () => call<AssistantStanding>({ method: 'GET' }),
    turn: (on) => call<AssistantStanding>({ method: 'POST', body: { on } }),
    async log({ did, subjectType, subjectId, label }) {
      const { error } = await client
        .from('assistant_log')
        .insert({ did, subject_type: subjectType, subject_id: subjectId, label: label.slice(0, 200) })
      if (error !== null) throw new Error(error.message)
    },
    async latest() {
      const { data, error } = await client
        .from('assistant_log')
        .select('id, at, did, subject_type, subject_id, label')
        .order('at', { ascending: false })
        .limit(LATEST)
      if (error !== null) throw new Error(error.message)
      return (data as Record<string, string>[]).map((row) => ({
        id: String(row['id']),
        at: String(row['at']),
        did: row['did'] as AssistantDid,
        subjectType: row['subject_type'] as 'document',
        subjectId: String(row['subject_id']),
        label: String(row['label']),
      }))
    },
  }
}
