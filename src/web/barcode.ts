/**
 * A barcode, read off the camera on this device.
 *
 * The browser's own reader where it has one (Android), and ours where it has
 * not (iPhones, most computers). Nothing is recorded or sent, and the camera
 * goes off the moment there is an answer, or nobody is waiting for one.
 */
import { codeEngine } from './engines'
import { inTime } from './inTime'

type Reader = (video: HTMLVideoElement) => Promise<string | undefined>
interface Detector {
  detect(source: CanvasImageSource): Promise<readonly { rawValue: string }[]>
}
interface DetectorMaker {
  new (options: { formats: readonly string[] }): Detector
  getSupportedFormats(): Promise<readonly string[]>
}

/** What is printed on goods and cartons. A QR code on a box is an advert. */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'] as const
const OURS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF'] as const
const BETWEEN_LOOKS_MS = 90
const ONE_LOOK_MS = 10_000
const WIDEST = 960

/** A shop's code is said with or without a nought in front, by who reads it. */
export const sameCode = (code: string): string => code.trim().replace(/^0(\d{12})$/, '$1')

export async function nativeReader(): Promise<Reader | undefined> {
  const { BarcodeDetector: Maker } = globalThis as { BarcodeDetector?: DetectorMaker }
  if (Maker === undefined) return undefined
  try {
    const able = await inTime(Maker.getSupportedFormats(), ONE_LOOK_MS)
    // One that reads only some of them would be blamed on the box.
    if (!FORMATS.every((format) => able.includes(format))) return undefined
    const detector = new Maker({ formats: FORMATS })
    return async (video) => (await detector.detect(video))[0]?.rawValue
  } catch {
    return undefined
  }
}

async function ourReader(): Promise<Reader> {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader')
  await prepareZXingModule({ overrides: codeEngine(), fireImmediately: true })
  const canvas = document.createElement('canvas')
  const brush = canvas.getContext('2d', { willReadFrequently: true })
  if (brush === null) throw new Error('no canvas')
  return async (video) => {
    const scale = Math.min(1, WIDEST / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    brush.drawImage(video, 0, 0, canvas.width, canvas.height)
    const found = await readBarcodes(brush.getImageData(0, 0, canvas.width, canvas.height), { formats: [...OURS], maxNumberOfSymbols: 1 })
    return found[0]?.text
  }
}

/** Whether there is a camera this page may ask for. No camera, no button. */
export async function hasCamera(): Promise<boolean> {
  const { featurePolicy } = document as { featurePolicy?: { allowsFeature(name: string): boolean } }
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || featurePolicy?.allowsFeature('camera') === false) return false
  try {
    return (await navigator.mediaDevices.enumerateDevices()).some(({ kind }) => kind === 'videoinput')
  } catch {
    return false
  }
}

/** Looks through the camera until the same code is read twice running. */
export async function watchForCode(video: HTMLVideoElement, signal: AbortSignal, onLooking: () => void): Promise<string> {
  // Not hurried: a person may be reading the question their browser asks.
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
  })
  try {
    signal.throwIfAborted()
    video.srcObject = stream
    await inTime(video.play(), ONE_LOOK_MS)
    onLooking()
    const read = (await nativeReader()) ?? (await inTime(ourReader(), 30_000))
    let before: string | undefined
    for (;;) {
      signal.throwIfAborted()
      const code = video.videoWidth === 0 ? undefined : await inTime(read(video), ONE_LOOK_MS)
      if (code !== undefined && code !== '' && code === before) return sameCode(code)
      before = code
      await new Promise((next) => setTimeout(next, BETWEEN_LOOKS_MS))
    }
  } finally {
    stream.getTracks().forEach((track) => track.stop())
    video.srcObject = null
  }
}

export const cameraRefused = (cause: unknown): boolean => cause instanceof Error && cause.name === 'NotAllowedError'
