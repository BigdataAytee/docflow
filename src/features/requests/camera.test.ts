import { afterEach, describe, expect, it, vi } from 'vitest'

import { cameraDone, cameraOpened, photoLost } from './camera'

describe('a photo the phone lost by closing the app', () => {
  afterEach(() => {
    vi.useRealTimers()
    sessionStorage.clear()
  })

  it('is known when the app starts with the camera still open, and only once', () => {
    cameraOpened()
    expect(photoLost()).toBe(true)
    expect(photoLost()).toBe(false)
  })

  it('is not said when the photo came, when the app was there to see it, or long after', () => {
    expect(photoLost()).toBe(false)
    cameraOpened()
    cameraDone()
    expect(photoLost()).toBe(false)
    cameraOpened()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(photoLost()).toBe(false)
    sessionStorage.setItem('docflow.camera', String(Date.now() - 3_600_000))
    expect(photoLost()).toBe(false)
  })
})
