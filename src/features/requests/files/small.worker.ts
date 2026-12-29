/**
 * The pictures inside a PDF, made again at the size a page is read at. Off the
 * page's own thread: a scan is twenty megabytes once it is open.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib'

import { paint } from '../../../web/paint'
import { targetSize } from '../../photos/resize'
import { fewColours, unfiltered, withoutTurn } from './pixels'
import { WORTH, opened, through } from './pack'

/** Long edge of a picture in it: as much as is kept of a page. */
const EDGE = 2_200
const PRESS = 0.65
/** One picture of this many bytes is worth making again. */
const HEAVY = 30_000
/** Opened, this is all a phone has room for. */
const MOST_PIXELS = 40_000_000

const bitmapOf = (raw: Uint8Array, width: number, height: number, step: number): Promise<ImageBitmap> => {
  const image = new ImageData(width, height)
  for (let at = 0, from = 0; at < image.data.length; at += 4, from += step) {
    image.data[at] = raw[from] ?? 0
    image.data[at + 1] = raw[from + (step === 3 ? 1 : 0)] ?? 0
    image.data[at + 2] = raw[from + (step === 3 ? 2 : 0)] ?? 0
    image.data[at + 3] = 255
  }
  return createImageBitmap(image)
}

async function madeSmall(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  // Locked, it throws, and is kept as it came.
  const file = await PDFDocument.load(bytes, { updateMetadata: false })
  const { context } = file
  // Changed since it was made, it can hold a part twice: the old one goes, or no reader finds the new.
  const newest = new Map<number, PDFRef>()
  for (const [ref] of context.enumerateIndirectObjects()) {
    const held = newest.get(ref.objectNumber)
    const old = held === undefined ? undefined : held.generationNumber < ref.generationNumber ? held : ref
    if (old !== undefined) context.delete(old)
    if (old !== ref) newest.set(ref.objectNumber, ref)
  }
  const name = (of: string): ReturnType<typeof PDFName.of> => PDFName.of(of)
  const said = (dict: PDFDict, key: string): string => String(dict.lookup(name(key)) ?? '')
  const number = (dict: PDFDict | undefined, key: string): number => {
    const value = dict?.lookup(name(key))
    return value instanceof PDFNumber ? value.asNumber() : 0
  }
  /** How many colours a dot has, or 0 for a kind that is left alone. */
  const colours = (dict: PDFDict): number => {
    const space = dict.lookup(name('ColorSpace'))
    if (space instanceof PDFArray) {
      const profile = space.size() === 2 && String(space.lookup(0)) === '/ICCBased' ? space.lookup(1) : undefined
      const count = profile instanceof PDFRawStream ? number(profile.dict, 'N') : 0
      return count === 1 || count === 3 ? count : 0
    }
    return { '/DeviceRGB': 3, '/DeviceGray': 1 }[String(space)] ?? 0
  }
  const pictures: [PDFRef, PDFRawStream][] = []
  /** How see-through another picture is: it has to stay grey. */
  const masks = new Set<string>()
  for (const [ref, held] of context.enumerateIndirectObjects()) {
    if (!(held instanceof PDFRawStream) || said(held.dict, 'Subtype') !== '/Image') continue
    pictures.push([ref, held])
    for (const key of ['SMask', 'Mask']) {
      const mask = held.dict.get(name(key))
      if (mask instanceof PDFRef) masks.add(String(mask))
    }
  }
  for (const [ref, { dict, contents }] of pictures) {
    const [width, height, step] = [number(dict, 'Width'), number(dict, 'Height'), colours(dict)]
    if (contents.length < HEAVY || masks.has(String(ref)) || step === 0 || width * height > MOST_PIXELS) continue
    if (number(dict, 'BitsPerComponent') !== 8 || dict.has(name('Decode')) || dict.lookup(name('Mask')) instanceof PDFArray) continue
    const filter = said(dict, 'Filter').replace(/[[\]\s]/g, '')
    let from: Blob | null = null
    let dots: Uint8Array | null = null
    if (filter === '/DCTDecode') from = new Blob([new Uint8Array(withoutTurn(contents))], { type: 'image/jpeg' })
    else if (filter === '/FlateDecode') {
      const given = dict.lookup(name('DecodeParms'))
      const how = (given instanceof PDFArray ? given.lookup(0) : given) as PDFDict | undefined
      const predictor = number(how, 'Predictor')
      if (predictor > 1 && predictor < 10) continue
      const rows = await opened(contents)
      const raw = predictor >= 10 ? unfiltered(rows, width, height, step) : rows
      if (raw === null || raw.length < width * height * step) continue
      const few = fewColours(raw, width, height, step)
      if (few !== null) {
        const small = await through(few.rows, new CompressionStream('deflate'))
        if (small.length <= contents.length * WORTH) {
          const palette = context.obj([name('Indexed'), name('DeviceRGB'), PDFNumber.of(few.palette.length / 3 - 1), PDFHexString.of([...few.palette].map((byte) => byte.toString(16).padStart(2, '0')).join(''))])
          dict.set(name('ColorSpace'), palette)
          dict.set(name('BitsPerComponent'), PDFNumber.of(4))
          dict.set(name('Filter'), name('FlateDecode'))
          dict.delete(name('DecodeParms'))
          context.assign(ref, PDFRawStream.of(dict, small))
          continue
        }
      }
      dots = raw
    } else continue
    const picture = await (from === null ? bitmapOf(dots ?? contents, width, height, step) : createImageBitmap(from)).catch(() => null)
    if (picture === null) continue
    try {
      if (picture.width !== width || picture.height !== height) continue
      const to = targetSize(picture, EDGE)
      const canvas = new OffscreenCanvas(1, 1)
      paint(canvas, picture, { from: { width, height }, to, type: 'image/jpeg', quality: PRESS })
      const small = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: PRESS })).arrayBuffer())
      if (small.length > contents.length * WORTH) continue
      dict.set(name('Width'), PDFNumber.of(to.width))
      dict.set(name('Height'), PDFNumber.of(to.height))
      dict.set(name('ColorSpace'), name('DeviceRGB'))
      dict.set(name('Filter'), name('DCTDecode'))
      dict.delete(name('DecodeParms'))
      context.assign(ref, PDFRawStream.of(dict, small))
    } finally {
      picture.close()
    }
  }
  return new Uint8Array(await file.save({ addDefaultPage: false, updateFieldAppearances: false, /* The new one is not always the first, which a packed list cannot say. */ useObjectStreams: false }))
}

self.onmessage = async ({ data }: MessageEvent<Uint8Array>) => {
  const say = (answer: Uint8Array | string): void => (self as unknown as { postMessage(answer: Uint8Array | string): void }).postMessage(answer)
  try {
    say(await madeSmall(data))
  } catch (cause) {
    say(String(cause))
  }
}
