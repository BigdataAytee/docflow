/** The microphone in the chat, by a finger as slow as fingers are (owner, 29 Dec 2026). */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { SpeechPort } from '../capture/port'
import { HoldToTalk } from './HoldToTalk'

vi.mock('../../app/context', async () => {
  const { stringsFor } = await import('../../domain/locale/data/strings')
  return { useCompany: () => ({ strings: stringsFor('en'), profile: { locale: 'EN-NG' } }) }
})
let on: () => void = () => undefined
let done: (text: string) => void = () => undefined
const stop = vi.fn(async () => undefined)
const heard = vi.fn()
const speech: SpeechPort = {
  availability: async () => ({ ok: true }),
  listen: ({ onListening }) => {
    on = onListening ?? on
    return new Promise((resolve) => (done = (text) => resolve({ text, partial: false })))
  },
  stop,
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
beforeEach(async () => {
  cleanup()
  vi.useFakeTimers()
  stop.mockClear()
  heard.mockClear()
  render(<HoldToTalk speech={speech} disabled={false} onHeard={heard} />)
  await wait(0)
})
afterEach(() => vi.useRealTimers())
const button = () => screen.getByRole('button')

it('goes on listening after a slow tap, and after one let go before the microphone was on', async () => {
  fireEvent.pointerDown(button(), { button: 0 })
  await wait(900)
  fireEvent.pointerUp(button())
  act(() => on())
  await wait(3_000)
  expect(stop).not.toHaveBeenCalled()
  fireEvent.pointerDown(button(), { button: 0 })
  expect(stop).toHaveBeenCalledOnce()
  await act(async () => done('two pumps'))
  expect(heard).toHaveBeenCalledWith('two pumps')
})

it('and stops when a finger that was held down is lifted', async () => {
  fireEvent.pointerDown(button(), { button: 0 })
  act(() => on())
  await wait(600)
  fireEvent.pointerUp(button())
  expect(stop).not.toHaveBeenCalled()
  await act(async () => done('x'))
  fireEvent.pointerDown(button(), { button: 0 })
  act(() => on())
  await wait(2_000)
  fireEvent.pointerUp(button())
  expect(stop).toHaveBeenCalledOnce()
})
