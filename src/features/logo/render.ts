/**
 * Marks, drawn (§O, "Quality and output").
 *
 * The drawing and the lettering are made apart: this returns the drawing as
 * SVG with no text in it, and says where any letters go. They are set later as
 * text, so a name is spelled exactly as it was typed.
 *
 * What is cut out is cut out, and not painted white, so a mark can lie on any
 * colour.
 */
import type { Concept } from './concepts'
import { MOTIFS, type Motif } from './motifs'

export const VIEWBOX = 100

export interface Letters {
  readonly text: string
  /** The middle of them, and the most room there is. */
  readonly x: number
  readonly y: number
  readonly size: number
  readonly width: number
}

export interface Mark {
  readonly svg: string
  readonly letters?: Letters
}

/** One drawing, `size` wide, with its middle at x, y. Small ones need thicker lines to be seen. */
function glyph(motif: Motif, x: number, y: number, size: number, ink: string): string {
  const scale = size / 24
  const weight = size < 34 ? 2.3 : 2
  return `<path transform="translate(${x - size / 2} ${y - size / 2}) scale(${scale})" d="${MOTIFS[motif]}" fill="none" stroke="${ink}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"/>`
}

/** `shape` in ink with `hole` cut through it. */
const cut = (id: string, shape: string, hole: string, ink: string): string =>
  `<mask id="${id}"><rect width="100" height="100" fill="#fff"/>${hole}</mask><g mask="url(#${id})" fill="${ink}">${shape}</g>`

export function markOf({ motif, construction }: Concept, ink: string, initials = ''): Mark {
  const hole = '#000'
  const wrap = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}">${body}</svg>`
  switch (construction) {
    case 'solid':
      return { svg: wrap(glyph(motif, 50, 50, 96, ink)) }
    case 'split':
      return {
        svg: wrap(
          `<clipPath id="l"><rect width="50" height="100"/></clipPath><g clip-path="url(#l)">${glyph(motif, 50, 50, 78, ink)}</g>` +
            cut('r', '<path d="M50 4h34a12 12 0 0 1 12 12v68a12 12 0 0 1-12 12H50Z"/>', glyph(motif, 50, 50, 78, hole), ink),
        ),
      }
    case 'seal':
      return {
        svg: wrap(
          `<circle cx="50" cy="50" r="46" fill="none" stroke="${ink}" stroke-width="4"/>` +
            `<circle cx="50" cy="50" r="38" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.01 4.97"/>` +
            glyph(motif, 50, 50, 46, ink),
        ),
      }
    case 'quilt':
      return {
        svg: wrap(
          cut('q', '<rect x="3" y="3" width="45" height="45" rx="9"/><rect x="52" y="52" width="45" height="45" rx="9"/>', glyph(motif, 25.5, 25.5, 33, hole) + glyph(motif, 74.5, 74.5, 33, hole), ink) +
            glyph(motif, 74.5, 25.5, 40, ink) +
            glyph(motif, 25.5, 74.5, 40, ink),
        ),
      }
    case 'crest':
      return {
        svg: wrap(
          cut('c', '<path d="M50 3c13 7 26 9 40 9v32c0 27-18 44-40 53C28 88 10 71 10 44V12c14 0 27-2 40-9Z"/>', `${glyph(motif, 50, 43, 48, hole)}<path d="M34 75h32" stroke="${hole}" stroke-width="3" stroke-linecap="round"/>`, ink),
        ),
      }
    case 'initials':
      return {
        svg: wrap(`${glyph(motif, 50, 82, 28, ink)}<path d="M6 82h22M72 82h22" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`),
        letters: { text: initials, x: 50, y: 34, size: 66, width: 96 },
      }
    case 'rising':
      return {
        svg: wrap(
          cut('u', '<path d="M4 66a46 46 0 0 1 92 0Z"/>', glyph(motif, 50, 45, 36, hole), ink) +
            `<path d="M10 76h80M22 86h56M36 96h28" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`,
        ),
      }
    case 'rosette':
      return {
        svg: wrap(
          `<circle cx="50" cy="50" r="7" fill="${ink}"/>` +
            [0, 60, 120, 180, 240, 300].map((turn) => `<g transform="rotate(${turn} 50 50)">${glyph(motif, 50, 17, 28, ink)}</g>`).join(''),
        ),
      }
  }
}
