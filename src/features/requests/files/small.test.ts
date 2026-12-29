// @vitest-environment node
/** Kept small, and the same file. The pictures themselves are in `tools/browser/orders.test.ts`. */
import { describe, expect, it, vi } from 'vitest'

import { KEPT_BYTES, PRESSES, pressed } from '../../photos/resize'
import { fewColours, unfiltered, withoutTurn } from './pixels'
import { opened, through } from './pack'
import { fileBytes, packedFile, smallPdf } from './small'

const outline = { from: { width: 10, height: 10 }, to: { width: 10, height: 10 } }
const blob = (size: number, type: string) => new Blob([new Uint8Array(size)], { type })

describe('a picture that is kept', () => {
  it('is pressed only until it is small', async () => {
    const make = vi.fn(async (...[wanted]: readonly { quality?: number; type: string }[]) => [blob(Math.round(KEPT_BYTES * ((wanted?.quality ?? 1) + 0.35)), wanted?.type ?? '')])
    const made = await pressed({ make } as never, outline)
    expect((made as Blob).size).toBeLessThanOrEqual(KEPT_BYTES)
    expect(make).toHaveBeenCalledTimes(3)
    expect((make.mock.calls.at(-1) as never)[0]).toMatchObject({ to: outline.to, quality: 0.6, type: 'image/webp' })
  })
  it('stops before the letters smear, and never takes a larger one', async () => {
    const sizes = [900_000, 700_000, 800_000, 750_000]
    let at = 0
    const make = async () => [blob(sizes[at++] ?? 0, 'image/webp')]
    expect(((await pressed({ make } as never, outline)) as Blob).size).toBe(700_000)
    expect(at).toBe(PRESSES.length)
  })
  it('is a JPEG where the browser makes no WebP', async () => {
    const make = async (wanted: { type: string }) => [wanted.type === 'image/webp' ? blob(10, 'image/png') : blob(20, wanted.type)]
    expect(((await pressed({ make } as never, outline)) as Blob).type).toBe('image/jpeg')
  })
})

describe('a file that is kept', () => {
  const url = (bytes: Uint8Array) => `data:application/gzip;base64,${Buffer.from(bytes).toString('base64')}`
  it('is packed, and comes back as it was', async () => {
    const came = new TextEncoder().encode('Hydraulic hose assembly, 12 pcs\n'.repeat(400))
    const small = await packedFile(came)
    expect(small?.length).toBeLessThan(came.length / 10)
    expect([...(await fileBytes(url(small ?? came), { name: 'a.txt', type: 'text/plain', packed: true }))]).toEqual([...came])
    expect([...(await fileBytes(url(came), { name: 'a.txt', type: 'text/plain' }))]).toEqual([...came])
  })
  it('is left alone where packing saves nothing', async () => {
    const noise = crypto.getRandomValues(new Uint8Array(20_000))
    expect(await packedFile(noise)).toBeNull()
  })
  it('is kept as it came when it cannot be opened, or is signed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const junk = new Uint8Array(200_000).fill(65)
    expect(await smallPdf(junk)).toBe(junk)
    const signed = new Uint8Array([...new TextEncoder().encode('%PDF-1.4 /ByteRange [0 1 2 3]'), ...junk])
    expect(await smallPdf(signed)).toBe(signed)
  })
  it('opens what a PDF packed, whatever it left after the end', async () => {
    const packed = await through(new Uint8Array(5_000).fill(7), new CompressionStream('deflate'))
    expect((await opened(new Uint8Array([...packed, 13, 10]))).length).toBe(5_000)
  })
  it('reads the rows of a PNG as they are written', () => {
    // One dot wide, two high, then every way a row may be told from the last.
    expect(unfiltered(new Uint8Array([0, 7, 2, 3]), 1, 2, 1)).toEqual(new Uint8Array([7, 10]))
    expect(unfiltered(new Uint8Array([1, 5, 5, 3, 1, 1, 4, 1, 1]), 2, 3, 1)).toEqual(new Uint8Array([5, 10, 3, 7, 4, 8]))
    expect(unfiltered(new Uint8Array([9, 1]), 1, 1, 1)).toBeNull()
    expect(unfiltered(new Uint8Array([0]), 1, 1, 1)).toBeNull()
  })
  it('keeps a page of print in a few colours, dot for dot, and leaves a photograph alone', () => {
    const ink = [255, 255, 255, 20, 20, 90, 255, 255, 255, 20, 20, 90, 20, 20, 90, 255, 255, 255]
    const few = fewColours(new Uint8Array(ink), 3, 2, 3)
    const dotAt = (x: number, y: number) => {
      const byte = few?.rows[y * 2 + (x >> 1)] ?? 0
      const shade = x % 2 === 0 ? byte >> 4 : byte & 15
      return [...(few?.palette.subarray(shade * 3, shade * 3 + 3) ?? [])]
    }
    expect([0, 1].flatMap((y) => [0, 1, 2].flatMap((x) => dotAt(x, y)))).toEqual(ink)
    expect(fewColours(new Uint8Array(30_000).map((_, at) => (at * 7919) % 256), 100, 100, 3)).toBeNull()
  })
  it('loses the note on which way up it was held, and nothing else', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xdb, 0, 3, 9, 0xff, 0xda, 8, 8])
    expect([...withoutTurn(jpeg)]).toEqual([0xff, 0xd8, 0xff, 0xdb, 0, 3, 9, 0xff, 0xda, 8, 8])
  })
})
