/**
 * HEIC, which is how an iPhone keeps a photo and which most browsers cannot
 * open. One that can (Safari) opens it itself; for the rest it is made a JPEG
 * here, on this device, before anything else looks at it.
 */
import { heicEngine } from '../../web/engines'
import { inTime } from '../../web/inTime'

/** By what is in it: Android and Windows often give it no type at all. */
export const isHeic = (bytes: Uint8Array): boolean =>
  /^ftyp(hei[cfmsx]|hev[cmsx]|mif1|msf1)$/.test(new TextDecoder('latin1').decode(bytes.subarray(4, 12)))

const UNPACK_MS = 40_000

export async function jpegOf(file: Blob): Promise<Blob> {
  const worker = heicEngine()
  try {
    const bytes = await file.arrayBuffer()
    return await inTime(
      new Promise<Blob>((done, failed) => {
        worker.onmessage = ({ data }: MessageEvent<{ jpeg?: Blob; failed?: string }>) =>
          data.jpeg === undefined ? failed(new Error(data.failed)) : done(data.jpeg)
        worker.onerror = () => failed(new Error('the HEIC reader did not start'))
        worker.postMessage(bytes, [bytes])
      }),
      UNPACK_MS,
    )
  } finally {
    worker.terminate()
  }
}
