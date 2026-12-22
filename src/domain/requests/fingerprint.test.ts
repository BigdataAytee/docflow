import { describe, expect, it } from 'vitest'

import { fingerprintOf } from './fingerprint'

const BYTES = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQg='

describe('The fingerprint of a screenshot (§I)', () => {
  it('is the same every time for the same bytes', async () => {
    const once = await fingerprintOf(`data:image/jpeg;base64,${BYTES}`)
    const twice = await fingerprintOf(`data:image/jpeg;base64,${BYTES}`)
    expect(once).toBe(twice)
    expect(once).toHaveLength(64)
  })

  it('ignores the header, which is metadata about the bytes', async () => {
    // The same picture saved as image/jpg and image/jpeg is the same picture.
    expect(await fingerprintOf(`data:image/jpg;base64,${BYTES}`)).toBe(
      await fingerprintOf(`data:image/jpeg;base64,${BYTES}`),
    )
  })

  it('differs for different bytes', async () => {
    expect(await fingerprintOf(`data:image/jpeg;base64,${BYTES}`)).not.toBe(
      await fingerprintOf('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBw=='),
    )
  })

  it('returns null rather than a guess when there are no bytes', async () => {
    expect(await fingerprintOf('data:image/jpeg;base64,')).toBeNull()
    expect(await fingerprintOf('')).toBeNull()
  })
})
