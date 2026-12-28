/** What a conversation is about, kept by the app: nothing lost by talking of something else. */
import { beforeEach, describe, expect, it } from 'vitest'

import type { AssistantMessage } from '../../data/assistant'
import { happened } from './happened'
import { type Describe, Threads, WHOLE, type What } from './threads'
import { trimmed } from './trim'

let things: Record<string, What>
const what = (line: string, names: readonly string[], words: string, waiting = false): What => ({ line, names, words, waiting })
const describeIt: Describe = (refs) => [...refs].reverse().map((ref) => things[ref]).find((each) => each !== undefined) ?? null

let threads: Threads
const say = (text: string): string => {
  threads.said(text, describeIt)
  return threads.state(describeIt)
}
const last = (state: string): string => /Worked on last[^:]*: (T\d+)/.exec(state)?.[1] ?? 'none'
const make = (card: string, input: object = {}): void => {
  const did = happened('create_document', input, JSON.stringify({ card }))
  if (did !== null) threads.touched(did)
  threads.used(input as Record<string, unknown>)
}

beforeEach(() => {
  threads = new Threads()
  things = {
    card_1: what('QUOTATION for Okoro and Sons, Pump, card_1, not saved', ['Okoro and Sons'], 'QUOTATION quotation Pump', true),
    card_2: what('INVOICE for Bola Stores, Cement, card_2, not saved', ['Bola Stores'], 'INVOICE invoice Cement', true),
    card_3: what('QUOTATION for Dangote, Valve, card_3, not saved', ['Dangote'], 'QUOTATION quotation Valve', true),
    r1: what('request REQ-0001 from Golden Sugar, request_id r1', ['REQ-0001', 'Golden Sugar'], 'request enquiry'),
  }
})

describe('the thread', () => {
  it('has nothing to say of the first thing said', () => expect(say('hello')).toBe(''))

  it('keeps what was just made as "that one", and the one before it aside', () => {
    say('quote okoro a pump')
    make('card_1')
    say('invoice for bola')
    make('card_2')
    const state = say('add 50% to that one')
    expect(last(state)).toBe('T2')
    expect(state).toMatch(/Set aside, nothing lost:\nT1: QUOTATION for Okoro and Sons/)
  })

  it.each([
    ['anyway, back to that quotation', 'T1'],
    ['go back to the pump one', 'T1'],
    ['okay the other one', 'T1'],
    ['what is the total for Okoro and Sons?', 'T1'],
    ['did we put delivery on the okoro one?', 'T1'],
    ['Continue', 'T2'],
    ['put the delivery at 3 weeks', 'T2'],
  ])('goes to the right one for "%s"', (text, thread) => {
    say('quote okoro a pump')
    make('card_1')
    say('invoice for bola')
    make('card_2')
    expect(last(say(text))).toBe(thread)
  })

  it('comes back to it after a question about nothing kept', () => {
    say('quote okoro a pump')
    make('card_1')
    say('quote dangote a valve')
    make('card_3')
    say('who owes me money?')
    const state = say('back to that quotation')
    expect(last(state)).toBe('T2')
    // Two are quotations, so it is told it may ask.
    expect(state).not.toContain('They may mean any of')
  })

  it('says it could be either when two fit, and nothing settles it', () => {
    for (const card of ['card_1', 'card_3', 'card_2']) {
      say('make it')
      make(card)
    }
    expect(say('back to that quotation')).toContain('They may mean any of T2, T1')
    expect(say('the valve one, back to that')).not.toContain('They may mean any of')
  })

  it('says which were made together', () => {
    say('do both')
    make('card_1')
    make('card_2')
    expect(say('add 10% to that one')).toContain('T1, T2 were made together')
    expect(say('thanks')).not.toContain('made together')
  })

  it('stays one thread when it is changed and saved, and two when one enquiry ends in two documents', () => {
    say('quote it')
    threads.touched({ on: ['r1'], now: 'r1' })
    make('card_1', { request_id: 'r1' })
    threads.touched({ on: ['card_1'], now: 'doc', made: true, did: 'saved as a draft' })
    things = { ...things, doc: what('QUOTATION for Okoro, document_id doc', ['Okoro'], 'QUOTATION') }
    // Looked at again, it is still the quotation.
    threads.touched({ on: ['r1'], now: 'r1' })
    expect(say('ok')).toMatch(/T1: QUOTATION for Okoro, document_id doc. Last: saved as a draft/)
    make('card_2', { request_id: 'r1' })
    const state = say('and now')
    expect(last(state)).toBe('T2')
    expect(state).toContain('T1: QUOTATION')
  })

  it('never leaves out one nobody has saved, however long ago', () => {
    say('first')
    make('card_1')
    for (let at = 0; at < 12; at += 1) {
      things[`x${at}`] = what(`customer number${at}`, [], '')
      say(`who is ${at}`)
      threads.touched({ on: [`x${at}`], now: `x${at}` })
    }
    const state = say('and')
    expect(state).toContain('card_1, not saved')
    expect(state).not.toContain('customer number2')
  })

  it('still knows the last document, when only somebody was looked up since', () => {
    say('quote okoro a pump')
    make('card_1')
    say('who is golden sugar')
    threads.touched({ on: ['r1'], now: 'r1' })
    expect(say('add 10% to that one')).toContain('The last document is T1')
  })

  it('does not speak of what is gone', () => {
    say('one')
    make('card_1')
    things = {}
    expect(say('two')).not.toContain('T1')
  })
})

describe('what they want every time', () => {
  it('is put on a new document, and what was wanted once is not', () => {
    say('delivery 3 weeks on this one')
    make('card_1', { delivery_time: '3 weeks' })
    expect(threads.wantedOn('quotation')).toEqual({})
    say('always use the modern design and delivery 2 weeks')
    make('card_2', { template: 'modern', delivery_time: '2 weeks', markup_percent: 50 })
    expect(threads.wantedOn('quotation')).toEqual({ template: 'modern', delivery_time: '2 weeks' })
    // A bill is not an offer, and no markup is ever put on unasked.
    expect(threads.wantedOn('invoice')).toEqual({ template: 'modern' })
    expect(say('next')).toContain('"always use the modern design and delivery 2 weeks"')
  })

  it.each(['add 50% on all the prices', 'show me every invoice', 'who is still outstanding?'])('does not take "%s" for one', (text) => {
    say('hello')
    expect(say(text)).not.toContain('for every time')
  })

  it('asks which markup, when there have been two', () => {
    say('add 50%')
    make('card_1', { markup_percent: 50 })
    expect(say('next')).toContain('Markup used before: 50%')
    make('card_2', { markup_percent: 30 })
    expect(say('the usual markup')).toContain('Two markups used before: 50% and 30%')
    make('card_3', { markup_percent: 0 })
    expect(say('no markup')).not.toMatch(/markups? used before/i)
  })
})

describe('what is sent', () => {
  const long = (turns: number): { messages: AssistantMessage[]; state: string } => {
    const messages: AssistantMessage[] = []
    let state = ''
    for (let at = 0; at < turns; at += 1) {
      state = say(`question ${at} ${'word '.repeat(40)}`)
      messages.push({ role: 'user', content: [{ type: 'text', text: `question ${at}` }] })
      if (at === turns - 1) break
      messages.push({ role: 'assistant', content: [{ type: 'tool_use', id: `t${at}`, name: 'search_records', input: {} }] })
      messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${at}`, content: 'x'.repeat(3_000) }] })
      messages.push({ role: 'assistant', content: [{ type: 'text', text: `answer ${at}` }] })
      threads.answered(at === 1 ? 'Done.\nWhat is their address?' : `answer ${at}`)
    }
    return { messages, state }
  }

  it('is the last few as they were, a line each before that, and never the whole', () => {
    const { messages, state } = long(12)
    const sent = trimmed(messages, { context: '<context>x</context>', state })
    const wire = JSON.stringify(sent)
    expect(sent[0]?.role).toBe('user')
    expect(wire).toContain('<context>')
    for (const at of [9, 10, 11]) expect(wire).toContain(`"question ${at}"`)
    expect(wire).toContain('answer 9')
    expect(wire).not.toContain('answer 8')
    // Only the exchange before still has what it looked up.
    expect(wire.match(/x{3000}/g)).toHaveLength(1)
    expect(state).toMatch(/Said before, oldest first:\n"question 1 word/)
    expect(state).toContain('What is their address? → "question 2')
    // What they typed is the last of it.
    expect((sent.at(-1)?.content as readonly { text?: unknown }[]).at(-1)?.text).toBe('question 11')
  })

  it('stops growing', () => {
    const size = (turns: number): number => {
      threads = new Threads()
      const { messages, state } = long(turns)
      return JSON.stringify(trimmed(messages, { context: 'c', state })).length
    }
    expect(size(60) - size(15)).toBeLessThan(200)
    expect(WHOLE).toBe(3)
  })
})

describe('what a tool really did', () => {
  it('is nothing when nothing was shown', () => {
    expect(happened('create_document', {}, 'Nobody said that.')).toBeNull()
    expect(happened('search_records', {}, '{"found":1}')).toBeNull()
  })
  it('follows a change from the card before it, and a corrected copy from the one issued', () => {
    expect(happened('change_document', { document_id: 'card_1', markup_percent: 50 }, '{"card":"card_4","old_document_id":"old"}\nNot everything could be loaded')).toMatchObject({
      on: ['card_1', 'old'], now: 'card_4', made: true, did: 'changed (markup percent), shown as card_4, not saved',
    })
  })
})
