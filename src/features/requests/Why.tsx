/** WHY IT MATCHED: which page, and the words around what was typed. */

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import type { Excerpt, Hit, Range } from './match'

/** One look for a match, wherever it is drawn as text. */
const MARK = 'rounded bg-status-warn-tint px-0.5 font-semibold text-status-warn'

export function Marked({ before, match, after }: Excerpt) {
  return (
    <>
      {before}
      <mark className={MARK}>{match}</mark>
      {after}
    </>
  )
}

/** A whole page of words with every match lit. */
export function MarkedText({ text, ranges }: { readonly text: string; readonly ranges: readonly Range[] }) {
  let from = 0
  return (
    <>
      {ranges.map((range) => {
        // Two words of one search can overlap; the second starts where the first stopped.
        const start = Math.max(from, range.start)
        if (range.end <= start) return null
        const gap = text.slice(from, start)
        from = range.end
        return (
          <span key={range.start}>
            {gap}
            <mark className={MARK}>{text.slice(start, range.end)}</mark>
          </span>
        )
      })}
      {text.slice(from)}
    </>
  )
}

export function Why({ hit }: { readonly hit: Hit }) {
  const { strings } = useCompany()
  return (
    <span className="line-clamp-2 max-w-full text-xs [overflow-wrap:anywhere]">
      {hit.page !== undefined && (
        <span className="font-semibold">
          {format(strings.requests.onPage, { n: String(hit.page + 1) })}{' '}
        </span>
      )}
      <Marked {...hit.excerpt} />
    </span>
  )
}
