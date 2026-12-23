/**
 * Saved customers whose name SOUNDS like one that was heard.
 *
 * A listener that has never met Okoro hears "a Coro". The nearest names are
 * offered to be tapped and never chosen: the wrong customer behind a name that
 * looks right is worse than an empty box.
 */

/** "Okoro & Sons" and "o'koro and sons" said aloud are one run of sounds. */
const sounds = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/&/g, 'and')
    .replace(/\b(?:ltd|limited|enterprises?|company|co|plc|inc)\b/g, '')
    .replace(/ph/g, 'f')
    .replace(/[^\p{L}\d]/gu, '')
    .replace(/[ckq]+/g, 'k')
    .replace(/(.)\1+/g, '$1')

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      next.push(
        Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)),
      )
    }
    row = next
  }
  return row[b.length] ?? 0
}

/** A third of the name may be wrong. Beyond that it is a different name. */
const NEAR = 1 / 3

export function soundsLike<T extends { readonly name: string }>(heard: string, customers: readonly T[]): T[] {
  const said = sounds(heard)
  if (said.length < 3) return []
  return customers
    .filter((row) => row.name.trim().toLowerCase() !== heard.trim().toLowerCase())
    .map((row) => {
      const name = sounds(row.name)
      return { row, off: name === '' ? 1 : distance(said, name) / Math.max(said.length, name.length) }
    })
    .filter(({ off }) => off <= NEAR)
    .sort((a, b) => a.off - b.off)
    .slice(0, 3)
    .map(({ row }) => row)
}
