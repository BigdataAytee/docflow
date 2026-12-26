/** The lock is never the reason records cannot be reached (Rule #6). */
import { describe, expect, it, vi } from 'vitest'

import { type Authenticator, DEFAULT_LOCK, attemptUnlock, shouldLock } from './lock'

const on = { keyId: 'k1', graceSeconds: 30 }
const device = (over: Partial<Authenticator> = {}) => ({
  available: vi.fn(async () => true),
  enrol: vi.fn(async (): Promise<string | null> => 'k2'),
  verify: vi.fn(async () => true),
  ...over,
})

describe('when it locks', () => {
  it('is off until somebody turns it on', () => {
    expect(shouldLock(DEFAULT_LOCK, null, 0)).toBe(false)
    expect(shouldLock(DEFAULT_LOCK, 0, 10_000_000)).toBe(false)
  })
  it('locks when opened, and after half a minute out of sight, and not before', () => {
    expect(shouldLock(on, null, 1_000)).toBe(true)
    expect(shouldLock(on, 1_000, 30_999)).toBe(false)
    expect(shouldLock(on, 1_000, 31_000)).toBe(true)
  })
})

describe('opening it', () => {
  it('asks with the key it has, and a refusal changes nothing', async () => {
    const phone = device({ verify: vi.fn(async () => false) })
    expect(await attemptUnlock(phone, on)).toEqual({ outcome: 'refused' })
    expect(phone.verify).toHaveBeenCalledWith('k1')
    expect(phone.enrol).not.toHaveBeenCalled()
    expect(await attemptUnlock(device(), on)).toEqual({ outcome: 'unlocked' })
  })
  it('turns itself off on a device that can no longer ask', async () => {
    const phone = device({ available: async () => false })
    expect(await attemptUnlock(phone, on)).toEqual({ outcome: 'unavailable', settings: { ...on, keyId: null } })
    expect(phone.verify).not.toHaveBeenCalled()
  })
  it('opens with a new key where the old one is lost, only for whoever the device knows', async () => {
    expect(await attemptUnlock(device(), on, true)).toEqual({ outcome: 'unlocked', settings: { ...on, keyId: 'k2' } })
    expect(await attemptUnlock(device({ enrol: async () => null }), on, true)).toEqual({ outcome: 'refused' })
  })
})
