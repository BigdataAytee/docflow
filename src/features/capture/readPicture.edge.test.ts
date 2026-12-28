/** The Worker's half of reading a picture, with a pretend model. */
import { describe, expect, it, vi } from 'vitest'

import { type Deps } from '../../../worker/rules'
import { MAX_PICTURE, pictures, readFrom } from '../../../worker/read'

const PICTURE = 'data:image/jpeg;base64,/9j/4AAQ'
const PAGE = '{"buyer":"Kano Flour Mills","reference":"80600","deadline":null,"delivery_location":"N/A","lines":[{"item_number":"32A66-10101","description":"STARTER  MOTOR","quantity":2,"unit":"NOS"},{"item_number":null,"description":"FAN BELT","quantity":null,"unit":null}]}'

function set(content = PAGE, finish_reason = 'stop') {
  const switches = { pictures: true, assistant: true }
  let used = 0
  const ask = vi.fn(async () => ({ choices: [{ finish_reason, message: { content } }], usage: { prompt_tokens: 1_000, completion_tokens: 100 } }))
  const deps: Deps = {
    personOf: async (token) => (token === 'stranger' ? null : { user: token, company: 'c', owner: token === 'owner' }),
    count: {
      used: async () => used,
      take: async (_person, most) => ((used += most), '2026-12-28'),
      settle: async (_day, most, cost) => (used += cost - most),
      emptied: async () => undefined,
      isOn: async (_company, what) => switches[what],
      turn: async (_company, what, on) => void (switches[what] = on),
      told: async () => '',
      tell: async () => undefined,
    },
    ask: ask as unknown as Deps['ask'],
    id: () => 'x',
  }
  return { deps, ask, used: () => used }
}
const post = (body: unknown, token = 'staff'): Request =>
  new Request('https://x/api/read', { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${token}` } })

describe('a picture', () => {
  it('comes back as what it says, with a blank for what it does not', async () => {
    const { deps, used } = set()
    const answer = await pictures(post({ picture: PICTURE }), deps)
    expect(answer).toMatchObject({ ok: true })
    expect((answer as { read: unknown }).read).toEqual({
      buyer: 'Kano Flour Mills',
      reference: '80600',
      lines: [{ item_number: '32A66-10101', description: 'STARTER MOTOR', quantity: 2, unit: 'NOS' }, { description: 'FAN BELT' }],
    })
    expect(used()).toBe(Math.ceil((1_000 * 9_091 + 100 * 27_273) / 1_000_000))
  })

  it('is a picture, and never an address for somebody else’s machine to fetch', async () => {
    const { deps, ask } = set()
    for (const picture of ['https://example.com/a.jpg', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 7, undefined]) {
      expect(await pictures(post({ picture }), deps)).toEqual({ ok: false, reason: 'failed' })
    }
    expect(await pictures(post({ picture: PICTURE + 'A'.repeat(MAX_PICTURE) }), deps)).toEqual({ ok: false, reason: 'too_long' })
    expect(ask).not.toHaveBeenCalled()
  })

  it('is not half read: a table cut short is given back as nothing', async () => {
    const { deps } = set(PAGE, 'length')
    expect(await pictures(post({ picture: PICTURE }), deps)).toEqual({ ok: false, reason: 'cut_short' })
  })

  it('is looked at only for somebody in a business that allows it', async () => {
    const { deps, ask } = set()
    expect(await pictures(post({ picture: PICTURE }, 'stranger'), deps)).toEqual({ ok: false, reason: 'signed_out' })
    expect(await pictures(post({ on: false }), deps)).toEqual({ ok: false, reason: 'not_yours' })
    expect(await pictures(post({ on: false }, 'owner'), deps)).toMatchObject({ on: false })
    expect(await pictures(post({ picture: PICTURE }), deps)).toEqual({ ok: false, reason: 'off' })
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('what the model wrote', () => {
  it('is held to the shape, whatever is said around it', () => {
    expect(readFrom('```json\n{"lines":[]}\n```')).toEqual({ lines: [] })
    expect(readFrom('I could not see a table.')).toBeNull()
    expect(readFrom('{"buyer":"x"}')).toBeNull()
    expect(readFrom(null)).toBeNull()
  })
  it('never makes a number of what is not one, nor an item of nothing', () => {
    expect(readFrom('{"lines":[{"description":"HOSE","quantity":"12"},{"description":"PIPE","quantity":"a few"},{"description":"CLIP","quantity":-3},{"description":"","quantity":4},null]}')).toEqual({
      lines: [{ description: 'HOSE', quantity: 12 }, { description: 'PIPE' }, { description: 'CLIP' }],
    })
  })
  it('keeps a short name only when every word of it is on the page', () => {
    const said = (name: string) => readFrom(JSON.stringify({ lines: [{ description: 'PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,OUTLET SIZE DN50', name }] }))?.lines[0]?.name
    expect(said('Sewage pump')).toBe('Sewage pump')
    expect(said('Sewage pumps')).toBe('Sewage pumps')
    expect(said('Grundfos sewage pump')).toBeUndefined()
    expect(said('Sewage pump DN80')).toBeUndefined()
    expect(said('null')).toBeUndefined()
  })
})

describe('somebody’s details', () => {
  const CARD = '{"name":"Bola Ade","company":"Lekki Farms Ltd","phone":"0803 222 1111","email":"not one","address":null,"role":"N/A"}'
  it('come back from words, with only what has the shape of what it says it is', async () => {
    const { deps, used } = set(CARD)
    expect(await pictures(post({ words: 'Bola Ade' }), deps)).toEqual({ ok: true, contact: { name: 'Bola Ade', company: 'Lekki Farms Ltd', phone: '0803 222 1111' } })
    expect(used()).toBeGreaterThan(0)
  })
  it('come back from a picture of a card, and never from one that asks for things', async () => {
    const on = async (lines: string) => ((await pictures(post({ picture: PICTURE }), set(`{"lines":${lines},"contact":${CARD}}`).deps)) as { read: object }).read
    expect(await on('[]')).toMatchObject({ contact: { name: 'Bola Ade' } })
    expect(await on('[{"description":"FAN BELT"}]')).not.toHaveProperty('contact')
  })
  it('are asked for only of a short text, by somebody known, where the assistant is on', async () => {
    const { deps, ask } = set(CARD)
    expect(await pictures(post({ words: 'x'.repeat(1_001) }), deps)).toEqual({ ok: false, reason: 'too_long' })
    expect(await pictures(post({ words: 'Bola' }, 'stranger'), deps)).toEqual({ ok: false, reason: 'signed_out' })
    await deps.count.turn('c', 'assistant', false)
    expect(await pictures(post({ words: 'Bola' }), deps)).toEqual({ ok: false, reason: 'off' })
    expect(ask).not.toHaveBeenCalled()
  })
})
