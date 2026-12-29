/**
 * Asks the app's own Worker something, as whoever is signed in.
 *
 * WHAT WENT WRONG IS SAID AS WHAT IT WAS (owner, 29 Dec 2026). A crash on the
 * server was once called a bad connection, to somebody with a perfectly good
 * one. And what may only be passing is asked again before anybody is told.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

import { events } from '../../../worker/live'

type Said<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string }

/** Between one try and the next. Nothing asked here writes a record, so asking twice does no harm. */
const AGAIN_MS = [500, 2_000]
const PASSING = ['unreachable', 'failed', 'busy']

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

async function once<T>(path: string, how: RequestInit, tell?: (soFar: string) => void): Promise<Said<T>> {
  let answer: Response
  try {
    answer = await fetch(path, how)
  } catch (cause) {
    console.warn('Nothing came back from', path, cause)
    return { ok: false, reason: 'unreachable' }
  }
  try {
    if (tell !== undefined && answer.body !== null && (answer.headers.get('content-type') ?? '').startsWith('text/event-stream')) return await wholeOf<T>(answer.body, tell)
    return (await answer.json()) as Said<T>
  } catch (cause) {
    // It was reached: a page saying it broke, or an answer cut short on its way.
    console.warn('No whole answer from', path, answer.status, cause)
    return { ok: false, reason: globalThis.navigator?.onLine === false ? 'unreachable' : 'failed' }
  }
}

const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((done) => {
    const end = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', end)
      done()
    }
    const timer = setTimeout(end, ms)
    signal?.addEventListener('abort', end)
  })

/** Fails with the reason it gave; 'unreachable' only when nothing was reached at all. */
export async function askWorker<T>(
  client: SupabaseClient,
  path: '/api/assistant' | '/api/read',
  refuse: (reason: string) => Error,
  body?: object,
  signal?: AbortSignal,
  /** Hears the words as they are written. The answer is still the whole of it. */
  tell?: (soFar: string) => void,
): Promise<T> {
  const tokenOf = async (renew: boolean): Promise<string> => {
    const { data, error } = await (renew ? client.auth.refreshSession() : client.auth.getSession())
    const token = data.session?.access_token
    // Its time was up and nobody could be asked for another: they are still signed in.
    if (token === undefined) throw refuse(error?.name === 'AuthRetryableFetchError' ? 'unreachable' : 'signed_out')
    return token
  }
  let token = await tokenOf(false)
  let isRenewed = false
  for (let tries = 0; ; ) {
    // The last time all at once, in case it is the writing as it goes that is failing.
    const hears = tries < AGAIN_MS.length ? tell : undefined
    const said = await once<T>(
      path,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, ...(hears === undefined ? {} : { accept: 'text/event-stream' }), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        cache: 'no-store',
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...(signal === undefined ? {} : { signal }),
      },
      hears,
    )
    if (said.ok === true) return said
    const reason = said.reason ?? 'failed'
    const isStopped = (): boolean => signal?.aborted === true
    if (isStopped()) throw refuse(reason)
    if (reason === 'signed_out' && !isRenewed) {
      isRenewed = true
      token = await tokenOf(true)
      continue
    }
    const wait = AGAIN_MS[tries]
    if (wait === undefined || !PASSING.includes(reason) || globalThis.navigator?.onLine === false) throw refuse(reason)
    tries += 1
    await pause(wait, signal)
    if (isStopped()) throw refuse(reason)
  }
}
