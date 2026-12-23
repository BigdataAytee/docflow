/** The server's half of reading online, with a pretend Google and a pretend count. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FREE_READS, MAX_PICTURE_BYTES, answer, readAnswer, type Deps } from '../../../supabase/functions/read-picture/rules'

const word = (text: string, x: number, y: number, confidence = 0.9) => ({
  confidence,
  symbols: [...text].map((letter) => ({ text: letter })),
  // Google leaves a side at nought out.
  boundingBox: { vertices: [{ ...(x === 0 ? {} : { x }), y }, { x: x + 100, y }, { x: x + 100, y: y + 40 }, { ...(x === 0 ? {} : { x }), y: y + 40 }] },
})
const HANDWRITTEN = {
  responses: [{
    fullTextAnnotation: {
      text: '20 bags of cement\n',
      pages: [{ width: 1000, height: 800, blocks: [{ paragraphs: [{ words: [word('20', 0, 80), word('bags', 200, 80, 0.7)] }] }] }],
    },
  }],
}

let used = 0
let google: ReturnType<typeof vi.fn>
const deps = (over: Partial<Deps> = {}): Deps => ({
  userOf: async (token) => (token === 'theirs' ? 'user_1' : null),
  key: 'a-secret-key',
  limit: FREE_READS,
  take: async (limit) => (used >= limit ? null : (used += 1)),
  giveBack: async () => void (used -= 1),
  used: async () => used,
  tooOften: async () => false,
  fetch: google as unknown as typeof fetch,
  ...over,
})
const post = (body: BodyInit = 'picture', token = 'theirs'): Request =>
  new Request('https://x/read-picture', { method: 'POST', body, headers: { authorization: `Bearer ${token}` } })

beforeEach(() => {
  used = 0
  google = vi.fn(async () => new Response(JSON.stringify(HANDWRITTEN)))
})

describe('reading a picture on the server', () => {
  it('asks Google for a document’s words and hands them back in their places', async () => {
    const said = await answer(post(), deps())
    expect(said).toMatchObject({ ok: true, text: '20 bags of cement', used: 1, limit: 1000 })
    expect(said).toMatchObject({ words: [{ t: '20', x: 0, y: 0.1, w: 0.1, h: 0.05 }, { t: 'bags', x: 0.2 }] })
    expect((said as { sure: number }).sure).toBeCloseTo(0.8)
    const [url, sent] = google.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(sent.body))).toEqual({
      requests: [{ image: { content: btoa('picture') }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }] }],
    })
    expect(url, 'the key is in the address').not.toContain('a-secret-key')
    expect(JSON.stringify(said)).not.toContain('a-secret-key')
  })

  it('turns away whoever is not signed in to a business, before anything is spent', async () => {
    expect(await answer(post('picture', 'anon'), deps())).toEqual({ ok: false, reason: 'signed_out' })
    expect(await answer(new Request('https://x/', { method: 'POST', body: 'p' }), deps())).toEqual({ ok: false, reason: 'signed_out' })
    expect(google).not.toHaveBeenCalled()
    expect(used).toBe(0)
  })

  it('never asks for one more than the free ones', async () => {
    used = 999
    expect(await answer(post(), deps())).toMatchObject({ ok: true, used: 1000 })
    expect(await answer(post(), deps())).toEqual({ ok: false, reason: 'spent' })
    expect(google).toHaveBeenCalledTimes(1)
    expect(used).toBe(1000)
  })

  it('counts only what may be charged for', async () => {
    google.mockResolvedValueOnce(new Response('{}', { status: 403 }))
    expect(await answer(post(), deps())).toEqual({ ok: false, reason: 'failed' })
    google.mockResolvedValueOnce(new Response(JSON.stringify({ responses: [{ error: { message: 'bad image' } }] })))
    expect(await answer(post(), deps())).toEqual({ ok: false, reason: 'failed' })
    expect(used).toBe(0)
    // No answer came back, and it may have been read all the same.
    google.mockRejectedValueOnce(new Error('timed out'))
    expect(await answer(post(), deps())).toEqual({ ok: false, reason: 'failed' })
    expect(used).toBe(1)
  })

  it('says there is no key, too much, or too often', async () => {
    expect(await answer(post(), deps({ key: undefined }))).toEqual({ ok: false, reason: 'no_key' })
    expect(await answer(post(new Uint8Array(MAX_PICTURE_BYTES + 1)), deps())).toEqual({ ok: false, reason: 'too_big' })
    expect(await answer(post(), deps({ tooOften: async () => true }))).toEqual({ ok: false, reason: 'too_often' })
    expect(google).not.toHaveBeenCalled()
  })

  it('tells Settings how many are used, and whether it can read at all', async () => {
    used = 132
    const get = () => new Request('https://x/', { headers: { authorization: 'Bearer theirs' } })
    expect(await answer(get(), deps())).toEqual({ ok: true, ready: true, used: 132, limit: 1000 })
    expect(await answer(get(), deps({ key: '' }))).toMatchObject({ ready: false })
    expect(readAnswer({ responses: [{}] })).toEqual({ text: '', words: [], sure: 1 })
  })
})
