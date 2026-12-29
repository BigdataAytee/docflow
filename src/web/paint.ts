/**
 * ONE PICTURE, DRAWN AGAIN AT ANOTHER SIZE. The arithmetic and the painting,
 * the same on the drawing thread (`draw.worker.ts`) and, where a browser has
 * none, on the page.
 */
export interface Size {
  readonly width: number
  readonly height: number
}

/** What of the original is used, from its top left, and how big it is to be. */
export interface Outline {
  readonly from: Size
  readonly to: Size
}

export interface Wanted extends Outline {
  readonly type: 'image/jpeg' | 'image/png' | 'image/webp'
  readonly quality?: number
}

export function paint(canvas: HTMLCanvasElement | OffscreenCanvas, picture: ImageBitmap, { from, to, type }: Wanted): void {
  canvas.width = to.width
  canvas.height = to.height
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (pen === null) throw new Error('no canvas')
  if (type !== 'image/png') {
    // Paper, not black, behind a picture with see-through parts.
    pen.fillStyle = 'white'
    pen.fillRect?.(0, 0, to.width, to.height)
  }
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, 0, 0, from.width, from.height, 0, 0, to.width, to.height)
}
