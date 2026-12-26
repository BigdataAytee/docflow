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
    ['no-speech', 'nothing_captured'],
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
    second.engine.onend?.()
    await expect(second.answer).resolves.toEqual({ text: 'three rolls', partial: false })
  })

  it('gives up on one that never finishes, with what it has', async () => {
    const { answer, engine } = listen()
    engine.onstart?.()
    engine.says('three rolls')
    await browserListener.stop()
    await vi.advanceTimersByTimeAsync(8_000)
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
