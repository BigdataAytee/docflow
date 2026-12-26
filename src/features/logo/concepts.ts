/**
 * What counts as a distinct idea (§O's rubric).
 *
 * "Twenty ideas means twenty different core visual concepts or substantially
 * different compositions. Palette, font, background, rotation, or adding or
 * removing the name from the same mark do not count."
 *
 * So a CONCEPT is what the mark is of and how it is put together, and nothing
 * else: there is nowhere in it for a colour or a font to be written down, so a
 * recolour cannot pass for a new idea. Whether the name is beside it is the
 * layout, which is why the count is of concepts and not of pictures.
 */
import type { Motif } from './motifs'
import type { Meaning } from './vocabulary'

/** Different drawings, and not different styles of one. */
export const CONSTRUCTIONS = [
  /** The drawing by itself. */
  'solid',
  /** One half drawn, the other half cut out of a block. */
  'split',
  /** Inside a ring, like a stamp. */
  'seal',
  /** Four tiles, two drawn and two cut out. */
  'quilt',
  /** On a shield. */
  'crest',
  /** The business's initials, with the drawing under them. */
  'initials',
  /** Coming up over lines, like a sun over water. */
  'rising',
  /** Six of them around a centre. */
  'rosette',
] as const

export type Construction = (typeof CONSTRUCTIONS)[number]

/** Whether the company name is set beside the mark, and how. */
export type Layout = 'symbol' | 'horizontal' | 'stacked'

export interface Concept {
  readonly motif: Motif
  readonly construction: Construction
}

export const conceptKey = (concept: Concept): string => `${concept.motif}:${concept.construction}`

/**
 * Every concept there is, in the order they are offered.
 *
 * Neighbours differ in both what they are of and how they are built: four
 * takes on a gear read as one idea shown four times. The business's own trade
 * is used up before anything that stands for nothing in particular.
 */
export function conceptsFor({ motifs, plain, initials }: Meaning): Concept[] {
  const ways = CONSTRUCTIONS.filter((way) => way !== 'initials' || initials !== '')
  return [motifs, plain].flatMap((group) =>
    ways.flatMap((_, round) => group.map((motif, at): Concept => ({ motif, construction: ways[(at + round) % ways.length]! }))),
  )
}

/** §O: "at least twenty distinct ideas (five sets minimum)", four at a time. */
export const SET_SIZE = 4
export const MINIMUM_SETS = 5
export const MINIMUM_CONCEPTS = SET_SIZE * MINIMUM_SETS
