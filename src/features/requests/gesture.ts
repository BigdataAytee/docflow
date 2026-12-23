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

export const clampZoom = (scale: number, most = MAX_ZOOM): number =>
  Math.min(most, Math.max(1, scale))

/** Keeps a zoomed page from being thrown off the screen altogether. */
export const clampPan = (offset: number, scale: number, extent: number): number => {
  const slack = (extent * (scale - 1)) / 2
  return Math.min(slack, Math.max(-slack, offset))
}

interface Extent {
  readonly w: number
  readonly h: number
}

/** How far to zoom before the page is as wide as the screen. */
export const widthZoom = (stage: Extent, picture: Extent): number => {
  const fit = Math.min(stage.w / picture.w, stage.h / picture.h)
  return fit > 0 && Number.isFinite(fit) ? Math.max(1, stage.w / (picture.w * fit)) : 1
}

/** Past this a page fitted to the screen is a ribbon, not something to read. */
export const RIBBON = 1.6

/**
 * Where to open a page so the word somebody searched for can be seen.
 *
 * Only for a scrolling screenshot. An ordinary page already shows its whole
 * self with the word boxed, and opening that one zoomed would take the swipe
 * between pages away.
 */
export function focusOn(
  stage: Extent,
  picture: Extent,
  box: { readonly y: number; readonly h: number },
): { scale: number; x: number; y: number } | null {
  const scale = widthZoom(stage, picture)
  if (scale < RIBBON) return null
  // Exactly page-wide, so there is nothing to move sideways for.
  const tall = (picture.h * stage.w) / picture.w
  return {
    scale,
    x: 0,
    y: clampPan((0.5 - box.y - box.h / 2) * tall, scale, stage.h),
  }
}
