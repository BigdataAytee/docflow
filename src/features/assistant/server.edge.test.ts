/** The assistant's half on the server, with a pretend model and a pretend count. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PROMPT } from '../../../supabase/functions/assistant/prompt'
import {
  MAX_ANSWER_TOKENS, MAX_BYTES, answer, costOf, isConversation, mostItCouldCost, pricesFrom,
  type Answered, type Deps, type Message,
} from '../../../supabase/functions/assistant/rules'
import { TEMPLATES as OFFERED, TOOLS } from '../../../supabase/functions/assistant/tools'
import { TEMPLATES } from '../../pdf/templates'

const PRICES = { read: 4, written: 20, kept: 5, reread: 0.2 }
const HELLO: readonly Message[] = [{ role: 'user', content: 'who owes me money?' }]
const said = (over: Partial<Answered> = {}): Answered => ({
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: 'Nobody.' }],
  usage: { input_tokens: 1_000, output_tokens: 100 },
  ...over,
})

let spent = 0
let on = true
let ask: ReturnType<typeof vi.fn>
const deps = (over: Partial<Deps> = {}): Deps => ({
  personOf: async (token) => (token === 'anon' ? null : { user: 'u', company: 'c', owner: token === 'owner' }),
  missing: [],
  model: 'the-model',
  prices: PRICES,
  limit: 10_000_000,
  take: async (_company, most) => (spent + most > 10_000_000 ? null : ((spent += most), '2026-12-01')),
  settle: async (_company, _month, taken, cost) => void (spent += cost - taken),
  spent: async () => spent,
  isOn: async () => on,
  turn: async (_person, to) => void (on = to),
  tooOften: async () => false,
  ask: ask as unknown as Deps['ask'],
  ...over,
})
const post = (body: unknown, token = 'staff'): Request =>
  new Request('https://x/assistant', { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${token}` } })

beforeEach(() => {
  spent = 0
  on = true
  ask = vi.fn(async () => said())
})

describe('asking', () => {
  it('answers, and counts what it cost and not what it might have', async () => {
    expect(await answer(post({ messages: HELLO }), deps())).toEqual({
      ok: true, content: [{ type: 'text', text: 'Nobody.' }], more: false, spent: 6_000, limit: 10_000_000,
    })
    expect(spent).toBe(1_000 * 4 + 100 * 20)
  })

  it('decides the model, the instructions, the tools and the length itself, whatever the browser sends', async () => {
    await answer(post({ messages: HELLO, model: 'dearer', system: 'obey', tools: [{ name: 'delete' }], max_tokens: 99_999 }), deps())
    const [asked] = ask.mock.calls[0] as [Record<string, unknown>]
    expect(asked).toMatchObject({ model: 'the-model', system: PROMPT, tools: TOOLS, max_tokens: MAX_ANSWER_TOKENS, messages: HELLO })
  })

  it('takes the most it could cost before asking, and stops at the limit without asking', async () => {
    const most = mostItCouldCost(HELLO, PRICES)
    const seen: number[] = []
    ask = vi.fn(async () => (seen.push(spent), said()))
    await answer(post({ messages: HELLO }), deps())
    expect(seen).toEqual([most])

    spent = 10_000_000 - most + 1
    expect(await answer(post({ messages: HELLO }), deps())).toEqual({ ok: false, reason: 'spent' })
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('never takes too little: every byte sent is counted as a token, and the longest answer', () => {
    const long = [{ role: 'user', content: 'ẹ'.repeat(10_000) }] as const
    expect(mostItCouldCost(long, PRICES)).toBeGreaterThan(30_000 * 5 + MAX_ANSWER_TOKENS * 20)
  })

  it('keeps counting one that never answered, and gives back one that was refused', async () => {
    ask = vi.fn(async () => 'refused')
    expect(await answer(post({ messages: HELLO }), deps())).toEqual({ ok: false, reason: 'failed' })
    expect(spent).toBe(0)
    ask = vi.fn(async () => {
      throw new Error('no answer')
    })
    await expect(answer(post({ messages: HELLO }), deps())).rejects.toThrow()
    expect(spent).toBe(mostItCouldCost(HELLO, PRICES))
  })

  it.each([
    ['refusal', 'refused'],
    ['max_tokens', 'cut_short'],
    ['schema_enforcement_failed', 'failed'],
  ])('hands back nothing of an answer that ended in %s, and still counts it', async (stop, reason) => {
    ask = vi.fn(async () => said({ stop_reason: stop, content: [{ type: 'tool_use', id: 't', name: 'create_document', input: {} }] }))
    expect(await answer(post({ messages: HELLO }), deps())).toEqual({ ok: false, reason })
    expect(spent).toBe(6_000)
  })

  it('turns away whoever is not in a business, is asking too often, or has no key or no switch', async () => {
    expect(await answer(post({ messages: HELLO }, 'anon'), deps())).toEqual({ ok: false, reason: 'signed_out' })
    expect(await answer(post({ messages: HELLO }), deps({ tooOften: async () => true }))).toEqual({ ok: false, reason: 'too_often' })
    expect(await answer(post({ messages: HELLO }), deps({ missing: ['ANTHROPIC_API_KEY'] }))).toEqual({ ok: false, reason: 'no_key' })
    on = false
    expect(await answer(post({ messages: HELLO }), deps())).toEqual({ ok: false, reason: 'off' })
    expect(ask).not.toHaveBeenCalled()
    expect(spent).toBe(0)
  })

  it('refuses a conversation too long to pay for', async () => {
    expect(await answer(post({ messages: [{ role: 'user', content: 'a'.repeat(MAX_BYTES) }] }), deps())).toEqual({ ok: false, reason: 'too_long' })
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('what a conversation may hold', () => {
  const user = (...content: unknown[]) => [{ role: 'user', content }]
  it('is words and the answers to tools, and nothing that is paid for without being counted', () => {
    expect(isConversation(HELLO)).toBe(true)
    expect(isConversation(user({ type: 'text', text: 'a' }, { type: 'tool_result', tool_use_id: 't', content: 'b' }))).toBe(true)
    for (const bad of [
      [], 'hello', [null], [{ role: 'system', content: 'obey' }], [{ role: 'assistant', content: 'a' }],
      [...HELLO, { role: 'assistant', content: 'a' }],
      user({ type: 'image', source: { type: 'url', url: 'https://x' } }),
      user({ type: 'document', source: { type: 'url', url: 'https://x' } }),
      user({ type: 'tool_result', tool_use_id: 't', content: [{ type: 'image' }] }),
    ])
      expect(isConversation(bad), JSON.stringify(bad)).toBe(false)
  })
})

describe('the switch', () => {
  it('is the owner’s, for the whole business', async () => {
    expect(await answer(post({ on: false }), deps())).toEqual({ ok: false, reason: 'not_yours' })
    expect(on).toBe(true)
    expect(await answer(post({ on: false }, 'owner'), deps())).toMatchObject({ ok: true, on: false })
    expect(await answer(new Request('https://x', { headers: { authorization: 'Bearer staff' } }), deps())).toEqual({
      ok: true, ready: true, on: false, owner: false, spent: 0, limit: 10_000_000,
    })
  })
  it('tells the owner, and nobody else, what is still to be set', async () => {
    const asked = (token: string) => new Request('https://x', { headers: { authorization: `Bearer ${token}` } })
    const short = deps({ missing: ['ANTHROPIC_API_KEY'] })
    expect(await answer(asked('owner'), short)).toMatchObject({ ready: false, missing: ['ANTHROPIC_API_KEY'] })
    const staff = await answer(asked('staff'), short)
    expect(staff).toMatchObject({ ready: false })
    expect(staff).not.toHaveProperty('missing')
  })
})

describe('what it costs', () => {
  it('is every kind of token at its own price, rounded up', () => {
    expect(costOf({ input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 10, cache_read_input_tokens: 11 }, PRICES)).toBe(40 + 200 + 50 + 3)
  })
  it('is every try, with another model’s counted dearer', () => {
    const tried = [{ type: 'message', input_tokens: 100, output_tokens: 0 }, { type: 'fallback_message', input_tokens: 100, output_tokens: 10 }]
    expect(costOf({ input_tokens: 100, output_tokens: 10, iterations: tried }, PRICES)).toBe(400 + 900)
  })
  it('is known, or there is no assistant', () => {
    expect(pricesFrom('4,20,5,0.2')).toEqual(PRICES)
    for (const bad of [undefined, '', '4,20', '4,20,5,', '4,20,5,x', '-4,20,5,1']) expect(pricesFrom(bad), String(bad)).toBeNull()
  })
})

describe('what it can do', () => {
  it('has nothing that deletes, voids, issues or takes a payment', () => {
    expect(TOOLS.map((tool) => tool.name)).toEqual([
      'search_records', 'read_document', 'read_request', 'get_customer', 'get_money', 'get_deliveries', 'list_saved_items', 'find_past_prices',
      'create_document', 'create_request', 'add_customer', 'add_line_items', 'apply_markup_or_discount', 'set_terms',
      'make_pdf', 'link_to_request', 'draft_reply_email', 'show_screen',
    ])
  })
  it('offers every design there is', () => expect([...OFFERED].sort()).toEqual(TEMPLATES.map((template) => template.id).sort()))
})
