/**
 * A SPREADSHEET AS THE TABLE IT IS (owner, 30 Dec 2026), out of the words kept
 * for its page: so one added before this is a table as well, and nothing is
 * read or fetched again.
 */
import { CELL } from './files/sheet'
import { columnsWorthHaving } from './rfq'

export interface TableCell {
  readonly text: string
  /** Where it is in the page's words, so that what was searched for can be lit in it. */
  readonly at: number
}
export interface SheetTable {
  readonly heads: readonly string[] | null
  readonly rows: readonly (readonly TableCell[])[]
  /** Those that say what is wanted and how many, when it says which they are. The rest are a tap away. */
  readonly main: readonly number[]
}
export interface Sheet {
  readonly before: string
  readonly tables: readonly SheetTable[]
  readonly after: string
}

const MOST_WORDS = 6
const isFigure = (text: string): boolean => /^[\d\s.,/%₦$£€-]+$/.test(text)
/** Nothing in it, or nought: a price nobody has filled in yet. */
const isNothing = (text: string): boolean => /^[0.,\s-]*$/.test(text)
/** Words and no figures, most of the way across, with something under them. */
const isHead = (row: readonly TableCell[], widest: number): boolean => {
  const said = row.filter(({ text }) => text !== '')
  return said.length >= 2 && said.length * 2 > widest && said.every(({ text }) => !isFigure(text) && text.split(' ').length <= MOST_WORDS)
}

function tableOf(all: readonly (readonly TableCell[])[], head: number): SheetTable {
  const [first, under] = head < 0 ? [undefined, all] : [all[head], all.slice(head + 1)]
  const widest = Math.max(...all.map((row) => row.length))
  const has = (test: (text: string) => boolean): number[] =>
    Array.from({ length: widest }, (_, column) => column).filter((column) => under.some((row) => !test(row[column]?.text ?? '')))
  // A column with nothing in it from top to bottom is only in the way.
  const kept = has((text) => text === '')
  const blank: TableCell = { text: '', at: 0 }
  const main = first === undefined ? null : columnsWorthHaving(first.map(({ text }) => text))
  const filled = new Set(has(isNothing))
  const shown = main === null ? kept : kept.filter((column) => main.includes(column) && filled.has(column))
  return {
    heads: first === undefined ? null : kept.map((column) => first[column]?.text ?? ''),
    rows: under.map((row) => kept.map((column) => row[column] ?? blank)),
    main: shown.map((column) => kept.indexOf(column)),
  }
}

/** Null for a page that is not one. */
export function sheetIn(text: string): Sheet | null {
  if (!text.includes(CELL)) return null
  let at = 0
  const lines = text.split('\n').map((line) => {
    const from = at
    at += line.length + 1
    return { line, from }
  })
  const isRow = ({ line }: { line: string }): boolean => line.includes(CELL)
  const [start, end] = [lines.findIndex(isRow), lines.map(isRow).lastIndexOf(true)]
  const rows = lines.slice(start, end + 1).filter(({ line }) => line.trim() !== '').map(({ line, from }) => {
    let column = from
    return line.split(CELL).map((cell): TableCell => {
      const found = { text: cell.trim(), at: column + cell.length - cell.trimStart().length }
      column += cell.length + CELL.length
      return found
    })
  })
  const widest = Math.max(...rows.map((row) => row.length))
  const head = rows.findIndex((row, index) => index < rows.length - 1 && isHead(row, widest))
  // What stands over the headings, a number or a name, is not under any of them.
  const tables = head > 0 ? [tableOf(rows.slice(0, head), -1), tableOf(rows.slice(head), 0)] : [tableOf(rows, head)]
  const words = (from: number, to?: number): string => lines.slice(from, to).map(({ line }) => line).join('\n').trim()
  return { before: words(0, start), tables, after: words(end + 1) }
}
