/**
 * A spreadsheet's rows as text, each figure still under its own heading.
 *
 * Between cells is a mark nobody types and no reader of pictures makes, so
 * that a row of a sheet is never taken for a line of prose with a number in it.
 */
export const CELL = '│'
/** One stray cell far to the right is not a hundred empty ones. */
const MOST_GAP = 60

export interface Cell {
  readonly column: number
  readonly said: string | number
}

/** What a sum came to, without the dust a computer leaves behind it. */
const plain = (said: string | number): string =>
  (typeof said === 'number' ? String(Number(said.toPrecision(15))) : said).replaceAll(CELL, '|').replace(/\s+/g, ' ').trim()

/** Empty cells between are kept, or everything after one is under the wrong heading. */
export function rowText(cells: readonly Cell[]): string {
  const row: string[] = []
  for (const { column, said } of cells) {
    const text = plain(said)
    if (text === '') continue
    for (let gap = column - row.length; gap > 0 && gap <= MOST_GAP; gap -= 1) row.push('')
    row.push(text)
  }
  return row.join(` ${CELL} `)
}

/** The cells of a row, or null when it is not one of a sheet's. */
export const cellsOf = (row: string): readonly string[] | null =>
  row.includes(CELL) ? row.split(CELL).map((cell) => cell.trim()) : null
