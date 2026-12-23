/** Opens and packs pictures off the page's own thread. `draw.ts` says why. */
import { paint, type Size, type Wanted } from './paint'

export type Ask =
  | { readonly id: number; readonly open: Blob }
  | { readonly id: number; readonly hold: ImageBitmap }
  | { readonly id: number; readonly make: readonly Wanted[] }
  | { readonly id: number; readonly close: true }

export type Answer = { readonly id: number } & (
  | { readonly size: Size }
  | { readonly made: readonly Blob[] }
  | { readonly failed: string }
)

const held = new Map<number, ImageBitmap>()
const answer = (message: Answer): void => (self as unknown as { postMessage(message: Answer): void }).postMessage(message)

self.onmessage = async ({ data: ask }: MessageEvent<Ask>) => {
  const { id } = ask
  try {
    if ('open' in ask || 'hold' in ask) {
      // The right way up: the camera says which way it was held.
      const picture = 'hold' in ask ? ask.hold : await createImageBitmap(ask.open, { imageOrientation: 'from-image' })
      held.set(id, picture)
      return answer({ id, size: { width: picture.width, height: picture.height } })
    }
    const picture = held.get(id)
    if ('close' in ask) {
      picture?.close()
      held.delete(id)
      return
    }
    if (picture === undefined) throw new Error('nothing open')
    const made = await Promise.all(
      ask.make.map((wanted) => {
        const canvas = new OffscreenCanvas(1, 1)
        paint(canvas, picture, wanted)
        return canvas.convertToBlob({ type: wanted.type, ...(wanted.quality === undefined ? {} : { quality: wanted.quality }) })
      }),
    )
    answer({ id, made })
  } catch (cause) {
    answer({ id, failed: String(cause) })
  }
}
