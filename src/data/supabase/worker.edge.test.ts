/** What is asked of the Worker, when the answer is a crash, half of one, or none. */
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { askWorker } from './worker'

const session = (token: string) => ({ data: { session: { access_token: token } }, error: null })
const auth = { getSession: vi.fn(), refreshSession: vi.fn() }
const client = { auth } as unknown as SupabaseClient
const answers = vi.fn<(path: string, how: RequestInit) => Promise<Response>>()
const refuse = (reason: string): Error => new Error(reason)

/** Cloudflare's own page for a Worker that crashed. */
const crash = () => new Response('<!DOCTYPE html><title>Worker threw exception</title>error code: 1101', { status: 500, headers: { 'content-type': 'text/html' } })
const whole = () => Response.json({ ok: true, content: 'Ten tyres.' })
const live = (...said: object[]) => new Response(said.map((each) => `:\n\ndata: ${JSON.stringify(each)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })

/** How it ends, with the waits between tries gone through at once. */
async function ending(signal?: AbortSignal, tell?: (soFar: string) => void): Promise<unknown> {
  const asked = askWorker<object>(client, '/api/assistant', refuse, { messages: [] }, signal, tell).catch((cause: Error) => cause.message)
  await vi.runAllTimersAsync()
  return asked
}
const headers = (call: number): Record<string, string> => answers.mock.calls[call]?.[1].headers as Record<string, string>

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  auth.getSession.mockReset().mockResolvedValue(session('old'))
  auth.refreshSession.mockReset().mockResolvedValue(session('new'))
  answers.mockReset()
  vi.stubGlobal('fetch', answers)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('asking the Worker', () => {
  it('asks again by itself when it crashed, and the person never knows', async () => {
    answers.mockResolvedValueOnce(crash()).mockResolvedValueOnce(whole())
    expect(await ending()).toMatchObject({ content: 'Ten tyres.' })
    expect(answers).toHaveBeenCalledTimes(2)
  })

  it('does not call a crash a bad connection', async () => {
    answers.mockImplementation(async () => crash())
    expect(await ending()).toBe('failed')
    expect(answers).toHaveBeenCalledTimes(3)
  })

  it('says it was not reached only when it was not', async () => {
    answers.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await ending()).toBe('unreachable')
    expect(answers).toHaveBeenCalledTimes(3)
  })

  it('with no connection at all, says so at once', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    answers.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await ending()).toBe('unreachable')
    expect(answers).toHaveBeenCalledTimes(1)
  })

  it('starts again when an answer is cut off, and the last time asks for it whole', async () => {
    answers.mockResolvedValueOnce(live({ more: 'Ten' })).mockResolvedValueOnce(live({ more: 'Ten' })).mockResolvedValueOnce(whole())
    const heard: string[] = []
    expect(await ending(undefined, (soFar) => heard.push(soFar))).toMatchObject({ content: 'Ten tyres.' })
    expect(heard).toEqual(['Ten', 'Ten'])
    expect([0, 1, 2].map((call) => headers(call)['accept'])).toEqual(['text/event-stream', 'text/event-stream', undefined])
  })

  it('asks for a new sign-in once before saying they are signed out', async () => {
    answers.mockResolvedValueOnce(Response.json({ ok: false, reason: 'signed_out' })).mockResolvedValueOnce(whole())
    expect(await ending()).toMatchObject({ ok: true })
    expect(headers(1)['authorization']).toBe('Bearer new')
    answers.mockImplementation(async () => Response.json({ ok: false, reason: 'signed_out' }))
    expect(await ending()).toBe('signed_out')
    expect(auth.refreshSession).toHaveBeenCalledTimes(2)
  })

  it('does not call somebody signed out when their sign-in could not be asked about', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError' } })
    expect(await ending()).toBe('unreachable')
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null })
    expect(await ending()).toBe('signed_out')
  })

  it.each(['off', 'spent', 'too_often', 'too_long', 'cut_short', 'no_account'])('takes %s for an answer', async (reason) => {
    answers.mockImplementation(async () => Response.json({ ok: false, reason }))
    expect(await ending()).toBe(reason)
    expect(answers).toHaveBeenCalledTimes(1)
  })

  it('asks no more once they have stopped it', async () => {
    const stop = new AbortController()
    answers.mockImplementation(async () => {
      stop.abort()
      throw new DOMException('Aborted', 'AbortError')
    })
    await ending(stop.signal)
    expect(answers).toHaveBeenCalledTimes(1)
  })
})
