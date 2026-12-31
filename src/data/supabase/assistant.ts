/** The assistant over the app's own Worker (`worker/`). What it did is written down in the account. */
import type { SupabaseClient } from '@supabase/supabase-js'

import type { Contact } from '../../features/contacts/contact'
import { NoAnswer, type Assistant, type AssistantAnswer, type AssistantDid, type AssistantStanding } from '../assistant'
import { askWorker } from './worker'

const LATEST = 50

export function createAssistant(client: SupabaseClient): Assistant {
  const call = <T,>(body?: object, signal?: AbortSignal, tell?: (soFar: string) => void): Promise<T> => askWorker<T>(client, '/api/assistant', (reason) => new NoAnswer(reason), body, signal, tell)
  return {
    ask: (messages, signal, about, tell) => call<AssistantAnswer>({ messages, about }, signal, tell),
    standing: () => call<AssistantStanding>(),
    turn: (on) => call<AssistantStanding>({ on }),
    tell: (told) => call<AssistantStanding>({ told }),
    learn: (learned) => call<AssistantStanding>({ learned }),
    contact: async (words, signal) => (await askWorker<{ readonly contact: Contact }>(client, '/api/read', (reason) => new NoAnswer(reason), { words }, signal)).contact,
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
