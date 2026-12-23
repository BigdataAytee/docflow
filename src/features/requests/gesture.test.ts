import { describe, expect, it } from 'vitest'

import { clampPan, clampZoom, meantBy, focusOn } from './gesture'
import { thumbCrop } from '../photos/resize'

const drag = (over: Partial<Parameters<typeof meantBy>[0]>) =>
  meantBy({ dx: 0, dy: 0, scale: 1, index: 1, count: 3, ...over })

describe('What a finger meant', () => {
  it('turns pages the way the language reads', () => {
    expect(drag({ dx: -100 })).toBe('next')
    expect(drag({ dx: 100 })).toBe('previous')
    expect(drag({ dx: 100, rtl: true })).toBe('next')
  })

  it('closes on a swipe down, not up, and not on a sideways one that sags', () => {
    expect(drag({ dy: 120 })).toBe('close')
    expect(drag({ dy: -120 })).toBe('stay')
    expect(drag({ dx: -130, dy: 100 })).toBe('next')
  })

  it('never leaves a zoomed page', () => {
    expect(drag({ dx: -300, scale: 2 })).toBe('stay')
    expect(drag({ dy: 300, scale: 2 })).toBe('stay')
  })

  it('keeps zoom and pan inside the page', () => {
    expect(clampZoom(0.2)).toBe(1)
    expect(clampZoom(40)).toBe(5)
    expect(clampPan(900, 2, 400)).toBe(200)
    expect(clampPan(-900, 2, 400)).toBe(-200)
  })
})

describe('A thumbnail is the top of the page', () => {
  it('cuts a long scrolling screenshot instead of shrinking it to a ribbon', () => {
    const { from, to } = thumbCrop({ width: 1080, height: 9000 })
    expect(to).toEqual({ width: 360, height: 480 })
    expect(from).toEqual({ width: 1080, height: 1440 })
  })

  it('keeps all of a wide one, and never enlarges', () => {
    expect(thumbCrop({ width: 1600, height: 800 }).to).toEqual({ width: 360, height: 180 })
    expect(thumbCrop({ width: 100, height: 80 }).to).toEqual({ width: 100, height: 80 })
  })
})

describe('opening on the word that was searched for', () => {
  const stage = { w: 390, h: 650 }
  it('leaves an ordinary page whole, so it still swipes', () => {
    expect(focusOn(stage, { w: 1080, h: 2000 }, { y: 0.9, h: 0.01 })).toBeNull()
  })
  it('brings a word far down a scrolling screenshot to the middle, page-wide', () => {
    const picture = { w: 1080, h: 12_000 }
    const there = focusOn(stage, picture, { y: 0.695, h: 0.01 })
    expect(there?.scale).toBeCloseTo(390 / (1080 * (650 / 12_000)))
    expect(there?.x).toBe(0)
    expect(there?.y).toBeCloseTo(-0.2 * 650 * (there?.scale ?? 0))
  })
})
