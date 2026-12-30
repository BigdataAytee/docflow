/** A page that came as a spreadsheet, as its table: what is wanted at once, and every column on a tap. */
import { Fragment, useMemo, useState } from 'react'

import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import type { RequestPage } from '../../domain/requests/types'
import type { Range } from './match'
import { type SheetTable, type TableCell, sheetIn } from './sheetRows'
import { MarkedText } from './Why'

export const isSheet = (page: RequestPage): boolean => page.assetId === undefined && sheetIn(page.text) !== null

const CELL = 'border-b border-edge/10 px-1.5 py-2 text-start align-top'
/** As many as go across a phone. */
const FEW = 6
/** A figure is not broken over two lines, and a description is not one letter wide. */
const wide = (text: string, isMany: boolean): string => (text.length > 24 ? `${isMany ? 'min-w-40' : 'min-w-24'} [overflow-wrap:anywhere]` : text.length > 14 ? '[overflow-wrap:anywhere]' : 'whitespace-nowrap')

function Lit({ cell, lit }: { cell: TableCell; lit: readonly Range[] }) {
  const end = cell.at + cell.text.length
  const here = lit.filter((range) => range.start < end && range.end > cell.at).map((range) => ({ start: Math.max(0, range.start - cell.at), end: Math.min(end, range.end) - cell.at }))
  return here.length === 0 ? cell.text : <MarkedText text={cell.text} ranges={here} />
}

/** `label` is for whoever has it read out. */
export function Table({ heads, rows, label, lit = [] }: { heads: readonly string[] | null; rows: readonly (readonly TableCell[])[]; label: string; lit?: readonly Range[] }) {
  return (
    // Its own box goes sideways, and the page never does.
    <div role="group" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-lg border border-edge/10">
      <table className="w-full border-collapse text-[13px] leading-snug">
        {heads !== null && (
          <thead>
            <tr>
              {heads.map((head, at) => (
                <th key={at} scope="col" className={`${CELL} bg-brand-tint font-semibold`}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, at) => (
            <tr key={at}>
              {row.map((cell, column) => (
                <td key={column} className={`${CELL} ${wide(cell.text, row.length > FEW)}`}>
                  <Lit cell={cell} lit={lit} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const only = <T,>(row: readonly T[], columns: readonly number[]): T[] => columns.flatMap((column) => row[column] ?? [])

export function SheetPage({ page, lit = [] }: { readonly page: RequestPage; readonly lit?: readonly Range[] }) {
  const { strings } = useCompany()
  const s = strings.requests
  const sheet = useMemo(() => sheetIn(page.text), [page.text])
  // What was searched for may be in a column that is not one of the first.
  const [isAll, setAll] = useState(lit.length > 0)
  if (sheet === null) return null
  const name = page.file?.name ?? ''
  const every = Math.max(...sheet.tables.map(({ rows }) => rows[0]?.length ?? 0))
  const hasMore = sheet.tables.some(({ main, rows }) => main.length < (rows[0]?.length ?? 0))
  const seen = ({ heads, rows, main }: SheetTable): Pick<SheetTable, 'heads' | 'rows'> => (isAll ? { heads, rows } : { heads: heads === null ? null : only(heads, main), rows: rows.map((row) => only(row, main)) })
  return (
    <div className="space-y-2 bg-surface p-2">
      {name !== '' && <p className="text-[13px] font-semibold [overflow-wrap:anywhere]">{name}</p>}
      {sheet.before !== '' && <p className="whitespace-pre-wrap text-[13px]">{sheet.before}</p>}
      {sheet.tables.map((table, at) => (
        <Fragment key={at}>{table.rows.length > 0 && <Table {...seen(table)} label={name === '' ? s.sheet : name} lit={lit} />}</Fragment>
      ))}
      {sheet.after !== '' && <p className="whitespace-pre-wrap text-[13px]">{sheet.after}</p>}
      {hasMore && (
        <button type="button" aria-expanded={isAll} onClick={() => setAll(!isAll)} className="tap-scale min-h-tap rounded-full bg-ink/5 px-4 text-[13px] font-semibold">
          {isAll ? s.sheetFewer : format(s.sheetAll, { count: String(every) })}
        </button>
      )}
    </div>
  )
}
