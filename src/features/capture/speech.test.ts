/** The browser's speech service, as badly behaved as browsers really are. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type Recogniser, browserListener, joined } from './speech'

let made: FakeService[] = []
class FakeService implements Recogniser {
  lang = ''
  continuous = false
  interimResults = false
  onstart: Recogniser['onstart'] = null
  onresult: Recogniser['onresult'] = null
  onerror: Recogniser['onerror'] = null
  onend: Recogniser['onend'] = null
  start = vi.fn()
  stop = vi.fn()
  abort = vi.fn()
  constructor() {
    made.push(this)
  }
  says(...pieces: string[]): void {
    this.onresult?.({ results: pieces.map((transcript) => Object.assign([{ transcript }], { isFinal: true })) })
  }
}
const listen = (over: Partial<Parameters<typeof browserListener.listen>[0]> = {}) => {
  const answer = browserListener.listen({ locale: 'EN-NG', ...over })
  answer.catch(() => undefined)
  return { answer, engine: made.at(-1) as FakeService }
}

beforeEach(() => {
  made = []
  vi.useFakeTimers()
  vi.stubGlobal('webkitSpeechRecognition', FakeService)
})
afterEach(() => {
  browserListener.cancel?.()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('listening', () => {
  it('gives the words, as they come and at the end', async () => {
    const onWords = vi.fn()
    const onListening = vi.fn()
    const { answer, engine } = listen({ onWords, onListening })
    expect(engine.lang).toBe('en-NG')
    engine.onstart?.()
    expect(onListening).toHaveBeenCalledOnce()
    engine.says('twenty bags', 'of cement')
    expect(onWords).toHaveBeenLastCalledWith('twenty bags of cement')
    await browserListener.stop()
    // The last word is still being said.
    expect(engine.stop).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(350)
    expect(engine.stop).toHaveBeenCalledOnce()
    engine.onend?.()
    await expect(answer).resolves.toEqual({ text: 'twenty bags of cement', partial: false })
  })

  it('is not offered where there is no such service', async () => {
    vi.unstubAllGlobals()
    await expect(browserListener.availability()).resolves.toEqual({ ok: false, why: 'no_engine' })
  })

  it.each([
    ['not-allowed', 'no_permission'],
    ['service-not-allowed', 'no_service'],
    ['audio-capture', 'no_microphone'],
    ['network', 'no_connection'],
    ['something new', 'engine_failed'],
  ])('says why: %s', async (error, refusal) => {
    const { answer, engine } = listen()
    engine.onerror?.({ error })
    engine.onend?.()
    await expect(answer).rejects.toMatchObject({ refusal })
  })

  it('keeps what was heard when the connection goes part-way', async () => {
    const { answer, engine } = listen()
    engine.says('three rolls')
    engine.onerror?.({ error: 'network' })
    engine.onend?.()
    await expect(answer).resolves.toEqual({ text: 'three rolls', partial: true })
  })

  it('goes on through every pause until it is told to stop', async () => {
    const onListening = vi.fn()
    const onWords = vi.fn()
    const { answer, engine } = listen({ onListening, onWords })
    engine.onstart?.()
    await vi.advanceTimersByTimeAsync(3_000)
    engine.says('make a quotation')
    engine.onend?.()
    await vi.advanceTimersByTimeAsync(60)
    const second = made[1] as FakeService
    second.onstart?.()
    await vi.advanceTimersByTimeAsync(8_000)
    // Nothing said in this one at all.
    second.onerror?.({ error: 'no-speech' })
    second.onend?.()
    await vi.advanceTimersByTimeAsync(60)
    const third = made[2] as FakeService
    third.onstart?.()
    third.says('make a')
    expect(onWords).toHaveBeenLastCalledWith('make a quotation make a')
    third.says('for two pumps')
    expect(onListening).toHaveBeenCalledOnce()
    await browserListener.stop()
    await vi.advanceTimersByTimeAsync(350)
    third.onend?.()
    await expect(answer).resolves.toEqual({ text: 'make a quotation for two pumps', partial: false })
    expect(made).toHaveLength(3)
  })

  it('can be finished between two turns, and never starts another', async () => {
    const { answer, engine } = listen()
    engine.onstart?.()
    engine.says('three rolls')
    engine.onend?.()
    await browserListener.stop()
    await expect(answer).resolves.toEqual({ text: 'three rolls', partial: false })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(made).toHaveLength(1)
  })

  it('stops by itself when nothing more is said, and does not try for ever', async () => {
    const { answer, engine } = listen()
    engine.onstart?.()
    engine.says('three rolls')
    await vi.advanceTimersByTimeAsync(25_350)
    engine.onend?.()
    await expect(answer).resolves.toEqual({ text: 'three rolls', partial: false })
    const broken = listen()
    for (let turn = 0; turn < 10; turn += 1) {
      ;(made.at(-1) as FakeService).onend?.()
      await vi.advanceTimersByTimeAsync(60)
    }
    await expect(broken.answer).rejects.toMatchObject({ refusal: 'nothing_captured' })
    expect(made).toHaveLength(5)
  })

  it('takes plain English where the country’s own is not known', async () => {
    const { engine } = listen()
    engine.onerror?.({ error: 'language-not-supported' })
    engine.onend?.()
    await vi.advanceTimersByTimeAsync(60)
    expect(made[1]?.lang).toBe('en')
  })

  it('keeps the last try at a sentence, and every sentence', async () => {
    const onWords = vi.fn()
    const { engine } = listen({ onWords })
    const heard = (...pieces: [string, number][]) => engine.onresult?.({ results: pieces.map(([transcript, confidence]) => Object.assign([{ transcript, confidence }], { isFinal: true })) })
    heard(['I went', 0], ['I want two', 0], ['I want to pumps', 0.9])
    expect(onWords).toHaveBeenLastCalledWith('I want to pumps')
    heard(['two bags', 0.9], ['two rolls', 0.9])
    expect(onWords).toHaveBeenLastCalledWith('two bags two rolls')
  })

  it('gives up on a service that never starts', async () => {
    const { answer, engine } = listen()
    await vi.advanceTimersByTimeAsync(45_000)
    await expect(answer).rejects.toMatchObject({ refusal: 'no_service' })
    expect(engine.abort).toHaveBeenCalled()
  })

  it('and sooner when it already has the microphone', async () => {
    vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'granted' }) } })
    const { answer } = listen()
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(answer).rejects.toMatchObject({ refusal: 'no_service' })
    const second = listen()
    second.engine.onstart?.()
    second.engine.says('three rolls')
    await vi.advanceTimersByTimeAsync(20_000)
    await browserListener.stop()
    second.engine.onend?.()
    await expect(second.answer).resolves.toEqual({ text: 'three rolls', partial: false })
  })

  it('gives up on one that never finishes, with what it has', async () => {
    const { answer, engine } = listen()
    engine.onstart?.()
    engine.says('three rolls')
    await browserListener.stop()
    await vi.advanceTimersByTimeAsync(8_350)
    await expect(answer).resolves.toEqual({ text: 'three rolls', partial: false })
  })

  it('turns the microphone off when it is left', async () => {
    const { answer, engine } = listen()
    engine.onstart?.()
    engine.says('three rolls')
    browserListener.cancel?.()
    expect(engine.abort).toHaveBeenCalled()
    await expect(answer).rejects.toMatchObject({ refusal: 'cancelled' })
  })
})

describe('putting the pieces together', () => {
  it('does not say it all twice when each piece holds the ones before', () => {
    expect(joined(['twenty', 'twenty bags', 'Twenty bags of cement'])).toBe('Twenty bags of cement')
  })
  it('keeps pieces that only follow each other', () => {
    expect(joined(['two bags', ' two rolls', ''])).toBe('two bags two rolls')
    expect(joined(['ten', 'tent poles'])).toBe('ten tent poles')
  })
})
