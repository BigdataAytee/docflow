/**
 * WHAT A FINGER MEANT, once it lifts off a full-screen page.
 *
 * Pure, and apart from the viewer, so the thresholds are testable without a
 * touch screen — the same split `resize.ts` makes between the arithmetic and
 * the canvas.
 */

export interface Drag {
  readonly dx: number
  readonly dy: number
  /** Above 1 the finger is moving AROUND the picture, never away from it. */
  readonly scale: number
  readonly index: number
  readonly count: number
  readonly rtl?: boolean
}

export type Meant = 'stay' | 'close' | 'next' | 'previous'

/** A deliberate swipe, not a tap that wandered. */
export const SWIPE = 56
export const CLOSE = 90
export const MAX_ZOOM = 5

export function meantBy({ dx, dy, scale, index, count, rtl = false }: Drag): Meant {
  if (scale > 1.01) return 'stay'
  if (Math.abs(dx) > Math.abs(dy)) {
    if (Math.abs(dx) < SWIPE) return 'stay'
    const forward = rtl ? dx > 0 : dx < 0
    if (forward) return index < count - 1 ? 'next' : 'stay'
    return index > 0 ? 'previous' : 'stay'
  }
  return dy >= CLOSE ? 'close' : 'stay'
}

export const clampZoom = (scale: number): number => Math.min(MAX_ZOOM, Math.max(1, scale))

/** Keeps a zoomed page from being thrown off the screen altogether. */
export const clampPan = (offset: number, scale: number, extent: number): number => {
  const slack = (extent * (scale - 1)) / 2
  return Math.min(slack, Math.max(-slack, offset))
}
