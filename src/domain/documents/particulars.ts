/**
 * The buyer's order number and a tax number, kept among a document's terms a
 * line each, so nothing new has to be stored. One design prints them beside
 * the number and the date (owner, 28 Dec 2026); the rest print them as terms.
 */
export interface Particulars {
  readonly order?: string
  readonly tin?: string
}

/** How each is written when the app writes it, and every way a person might. */
const LINES = {
  order: { name: 'Your reference', like: /^\s*(?:your reference|l\.?\s?p\.?\s?o\.?(?:\s*(?:no|number)\.?)?)\s*:\s*(\S.*?)\s*$/i },
  tin: { name: 'TIN NO', like: /^\s*tin(?:\s*(?:no|number)\.?)?\s*:\s*(\S.*?)\s*$/i },
} as const

const linesOf = (text: string | undefined): string[] => (text ?? '').split('\n')

/** From the first text that has each: a document's own come before the business's. */
export function particularsOf(...texts: readonly (string | undefined)[]): Particulars {
  const find = (key: keyof Particulars): string | undefined => {
    for (const line of texts.flatMap(linesOf)) {
      const found = LINES[key].like.exec(line)?.[1]
      if (found !== undefined) return found
    }
    return undefined
  }
  const order = find('order')
  const tin = find('tin')
  return { ...(order === undefined ? {} : { order }), ...(tin === undefined ? {} : { tin }) }
}

export const withoutParticulars = (text: string): string =>
  linesOf(text).filter((line) => !Object.values(LINES).some(({ like }) => like.test(line))).join('\n').trim()

/** The same terms with this one said, said again or taken out. */
export function withParticular(text: string | undefined, key: keyof Particulars, value: string): string | undefined {
  const others = linesOf(text).filter((line) => line.trim() !== '' && !LINES[key].like.test(line))
  const all = value.trim() === '' ? others : [`${LINES[key].name}: ${value.trim()}`, ...others]
  return all.length === 0 ? undefined : all.join('\n')
}
