/**
 * THE FACE OF A REQUEST: its first page, or its first words, in one frame.
 *
 * Anchored to the TOP of the picture, because that is where an email says who
 * it is from; the middle of a tall screenshot is a grey paragraph.
 */

import { useMemo } from 'react'

import type { Preview } from './preview'
import { sheetIn } from './sheetRows'

const MOST_ROWS = 12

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
        <span className="block h-full overflow-hidden p-2 text-[11px] leading-snug">
          {table.rows.slice(0, MOST_ROWS).map((row, at) => (
            <span key={at} className="mb-1 block border-b border-edge/10 pb-1">
              <span className="line-clamp-2">
                {table.main.map((column) => row[column]?.text ?? '').filter((said) => said !== '').join(' \u00B7 ')}
              </span>
            </span>
          ))}
        </span>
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
