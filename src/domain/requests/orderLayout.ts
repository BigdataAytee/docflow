/**
 * AN ORDER AS IT IS LAID OUT. A PDF gives its words in the order it was drawn,
 * which can be every label first and every figure after, or the left of the
 * page mixed with the right. Where each word stands is kept with the page, so
 * they are put back here: across, for the sums, and down, for the addresses.
 */
import { orderWords } from './orderMoney'
import type { RequestPage, RequestRecord } from './types'

interface Cell {
  readonly text: string
  readonly left: number
  readonly right: number
  readonly middle: number
  readonly tall: number
}
/** A page is about this much taller than it is wide. */
const TALL = 1.414

function rowsOf({ text, words = [] }: Pick<RequestPage, 'text' | 'words'>): Cell[][] {
  const seen = words.map(([start, end, x, y, w, h]) => ({ text: text.slice(start, end), left: x, right: x + w, middle: y + h / 2, tall: h })).sort((a, b) => a.middle - b.middle)
  const rows: Cell[][] = []
  for (const word of seen) {
    const row = rows.at(-1)
    if (row?.[0] !== undefined && word.middle - row[0].middle < Math.min(row[0].tall, word.tall) * 0.45) row.push(word)
    else rows.push([word])
  }
  return rows.map((row) => {
    const cells: Cell[] = []
    for (const word of row.sort((a, b) => a.left - b.left)) {
      const last = cells.at(-1)
      // Wider than any space between two words: another column.
      if (last !== undefined && word.left - last.right < word.tall * TALL * 0.8) cells[cells.length - 1] = { ...last, text: `${last.text} ${word.text}`, right: Math.max(last.right, word.right) }
      else cells.push(word)
    }
    return cells
  })
}

/** Each block of lines that stand under one another, whole, one after another. */
function columnsOf(rows: readonly (readonly Cell[])[]): string {
  const blocks: Cell[][] = []
  for (const cell of rows.flat()) {
    const under = blocks.find((block) => {
      const last = block.at(-1)
      return last !== undefined && Math.abs(last.left - cell.left) < 0.02 && cell.middle > last.middle && cell.middle - last.middle < Math.max(last.tall, cell.tall) * 3
    })
    if (under === undefined) blocks.push([cell])
    else under.push(cell)
  }
  return blocks.map((block) => block.map(({ text }) => text).join('\n')).join('\n\n')
}

export interface OrderRead {
  /** Everything on it. */
  readonly words: string
  /** The same, across the page. Absent where nobody knows where the words stood. */
  readonly rows?: string
  /** The same, down each column. */
  readonly columns?: string
}

export function readOrder(order: Pick<RequestRecord, 'pages'>): OrderRead {
  const words = orderWords(order)
  const placed = order.pages.filter((page) => (page.words?.length ?? 0) > 0)
  if (placed.length === 0) return { words }
  const pages = placed.map(rowsOf)
  return { words, rows: pages.map((rows) => rows.map((row) => row.map(({ text }) => text).join(' ')).join('\n')).join('\n'), columns: pages.map(columnsOf).join('\n\n') }
}

/** What one of the readings says, the plain one first. */
export const firstOf = <T>({ words, rows }: OrderRead, ask: (words: string) => T | null | undefined): T | null => ask(words) ?? (rows === undefined ? null : (ask(rows) ?? null))
