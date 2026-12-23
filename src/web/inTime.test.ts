import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TookTooLong, inTime, whileMoving } from './inTime'

const never = new Promise<never>(() => undefined)

describe('nothing is waited for for ever', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('hands back what was done in time, and refuses what never answers', async () => {
    await expect(inTime(Promise.resolve('here'), 10)).resolves.toBe('here')
    const stuck = expect(inTime(never, 1_000)).rejects.toBeInstanceOf(TookTooLong)
    await vi.advanceTimersByTimeAsync(1_000)
    await stuck
  })

  it('waits on while it moves, stops once it does not, and tells the work', async () => {
    let step: (quiet?: number) => void = () => undefined
    let told: AbortSignal | undefined
    let over = false
    const work = whileMoving(
      (signal, moved) => {
        told = signal
        step = moved
        return never
      },
      { quiet: 1_000, most: 60_000 },
    ).catch((cause: unknown) => {
      over = true
      return cause
    })
    for (let at = 0; at < 5; at += 1) {
      await vi.advanceTimersByTimeAsync(900)
      step()
    }
    expect(over).toBe(false)
    expect(told?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await work).toBeInstanceOf(TookTooLong)
    expect(told?.aborted, 'left running in the way of the next').toBe(true)
  })

  it('gives up in the end however well it says it is going', async () => {
    const work = whileMoving((_signal, moved) => {
      setInterval(moved, 100)
      return never
    }, { quiet: 1_000, most: 5_000 }).catch((cause: unknown) => cause)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await work).toBeInstanceOf(TookTooLong)
  })
})
