/**
 * THE FACE OF A REQUEST: its first page, or its first words, in one frame.
 *
 * Anchored to the TOP of the picture, because that is where an email says who
 * it is from; the middle of a tall screenshot is a grey paragraph.
 */

import { type ReactNode, useMemo } from 'react'

import type { Preview } from './preview'
import { type SheetTable, sheetIn } from './sheetRows'

const MOST_ROWS = 14
const CELL = 'table-cell border-b border-e border-edge/15 px-[0.3em] py-[0.35em] align-top'
/** One long cell takes the room there is, over two lines. A figure or a part number is never broken. */
const LONG = 18

/**
 * The sheet as a picture of itself: its headings, its rows and its lines, as
 * large as the frame lets it be. Spans, because it is drawn inside a button.
 */
function Small({ table: { heads, rows: all, main: wanted } }: { readonly table: SheetTable }) {
  const rows = all.slice(0, MOST_ROWS)
  // What only counts the rows is left to the table itself: here its room is worth more.
  const main = wanted.filter((column) => !rows.every((row, at) => row[column]?.text === String(at + 1)) || rows.length < 2)
  // How many letters across it is, which is how large they can be and all of it still be inside.
  const across = main.reduce((sum, column) => {
    const words = (heads?.[column] ?? '').split(' ')
    const said = rows.map((row) => row[column]?.text ?? '')
    return sum + 1 + Math.max(...words.map((word) => word.length), ...said.map((text) => (text.length > LONG ? LONG : text.length)))
  }, 0)
  const cells = (row: readonly string[]): ReactNode =>
    main.map((column) => {
      const said = row[column] ?? ''
      return (
        <span key={column} className={CELL}>
          <span className={said.length > LONG ? 'line-clamp-2 [overflow-wrap:anywhere]' : row === heads ? '' : 'whitespace-nowrap'}>{said}</span>
        </span>
      )
    })
  return (
    <span aria-hidden="true" data-sheet className="block h-full overflow-hidden [container-type:inline-size]">
      <span className="table w-full leading-tight" style={{ fontSize: `${Math.min(6, 100 / (across * 0.6)).toFixed(2)}cqw` }}>
        {heads !== null && <span className="table-row bg-brand-tint font-semibold">{cells(heads)}</span>}
        {rows.map((row, at) => (
          <span key={at} className="table-row">
            {cells(row.map(({ text }) => text))}
          </span>
        ))}
      </span>
    </span>
  )
}

export function Thumb({
  preview,
  count = 1,
  className,
  whole = false,
}: {
  readonly preview: Preview
  readonly count?: number
  readonly className: string
  /** All of it, for somebody copying down what it says. */
  readonly whole?: boolean
}) {
  const table = useMemo(() => (preview.kind === 'text' ? sheetIn(preview.text)?.tables.at(-1) : undefined), [preview])
  return (
    <span
      className={`relative block overflow-hidden rounded-lg border border-edge/10 bg-surface text-start ${className}`}
    >
      {preview.kind === 'image' ? (
        // Decorative: the button around it carries the name.
        <img
          src={preview.src}
          alt=""
          loading="lazy"
          decoding="async"
          className={whole ? 'mx-auto max-h-[60vh] max-w-full object-contain' : 'h-full w-full object-cover object-left-top'}
        />
      ) : table !== undefined ? (
        <Small table={table} />
      ) : (
        <span className="block h-full whitespace-pre-wrap p-2 text-[11px] leading-snug [overflow-wrap:anywhere]">
          {preview.text}
        </span>
      )}
      {count > 1 && (
        <span className="absolute bottom-1 end-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
          {count}
        </span>
      )}
    </span>
  )
}
