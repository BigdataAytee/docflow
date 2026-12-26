/**
 * An idea as a PNG with nothing behind it, which is what is shown, previewed,
 * kept and saved: one picture, so none of them can differ.
 */
import { inTime } from '../../web/inTime'
import type { Idea } from './engine'
import { markOf } from './render'

const LONG_EDGE = 512
const PAINTING_MS = 10_000
/** A name longer than this beside its mark goes on two lines. */
const ONE_LINE = 150
const FACES = ['system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', 'Georgia, "Times New Roman", "Noto Serif", serif'] as const

/** Broken once, where the two halves come out nearest to the same. */
export function linesOf(name: string, widthOf: (text: string) => number, most = ONE_LINE): readonly string[] {
  const words = name.trim().split(/\s+/)
  if (words.length < 2 || widthOf(words.join(' ')) <= most) return [words.join(' ')]
  const breaks = words.slice(1).map((_, at) => [words.slice(0, at + 1).join(' '), words.slice(at + 1).join(' ')] as const)
  const longest = (pair: readonly string[]): number => Math.max(...pair.map(widthOf))
  return breaks.reduce((best, next) => (longest(next) < longest(best) ? next : best))
}

async function drawing(svg: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await inTime(image.decode(), PAINTING_MS)
  return image
}

export async function paintIdea(idea: Idea, name: string, initials: string, ink: string): Promise<string> {
  const { svg, letters } = markOf(idea.concept, ink, initials)
  const art = await drawing(svg)
  const canvas = document.createElement('canvas')
  const brush = canvas.getContext('2d')
  if (brush === null) throw new Error('no canvas')
  // The same idea always in the same letters, and neighbours in different ones.
  const face = FACES[[...idea.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % FACES.length]!
  const font = (size: number): string => `700 ${size}px ${face}`

  const size = 25
  brush.font = font(size)
  const widthOf = (text: string): number => brush.measureText(text).width
  const lines = idea.layout === 'symbol' ? [] : linesOf(name, widthOf)
  const wide = Math.max(0, ...lines.map(widthOf))
  const tall = lines.length * size * 1.18
  const [width, height] =
    idea.layout === 'symbol' ? [100, 100] : idea.layout === 'horizontal' ? [100 + 14 + wide, 100] : [Math.max(100, wide), 100 + 12 + tall]

  // Setting the size wipes the font and everything else.
  const scale = LONG_EDGE / Math.max(width, height)
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  brush.scale(scale, scale)
  brush.fillStyle = ink
  brush.textBaseline = 'middle'
  const left = idea.layout === 'stacked' ? (width - 100) / 2 : 0
  brush.drawImage(art, left, 0, 100, 100)
  if (letters !== undefined) {
    brush.textAlign = 'center'
    brush.font = font(letters.size)
    // Shrunk to fit and never squeezed: squeezed letters are another font.
    brush.font = font(Math.min(letters.size, (letters.size * letters.width) / widthOf(letters.text)))
    brush.fillText(letters.text, left + letters.x, letters.y)
  }
  brush.font = font(size)
  brush.textAlign = idea.layout === 'stacked' ? 'center' : 'left'
  const [x, top] = idea.layout === 'stacked' ? [width / 2, 112] : [114, (100 - tall) / 2]
  lines.forEach((line, at) => brush.fillText(line, x, top + size * 1.18 * (at + 0.5)))
  return canvas.toDataURL('image/png')
}
