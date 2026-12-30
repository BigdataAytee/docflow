/** An answer as it is meant to be read: bold, lists, tables and paragraphs, and nothing else is made of it. */
import { Fragment, type ReactNode } from 'react'

import { useCompany } from '../../app/context'
import { Table } from '../requests/SheetTable'

const bold = (line: string): ReactNode[] =>
  line.split(/\*\*(.+?)\*\*/g).map((part, at) => (at % 2 === 1 ? <strong key={at}>{part}</strong> : <Fragment key={at}>{part}</Fragment>))

type Block = { readonly kind: 'ul' | 'ol' | 'p' | 'table'; readonly lines: string[] }

/** Links go nowhere here, and an id is nobody's to read (29 Dec 2026). Half of one, too, while it is still being written. */
const ID = /[ \t]*[([]?\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b[)\]]?/gi
const plain = (text: string): string => text.replace(/\[([^\]\n]+)\]\([^)\n]*(?:\)|$)/g, '$1').replace(ID, '')

export function blocksOf(written: string): Block[] {
  const text = plain(written)
  const blocks: Block[] = []
  let open: Block | undefined
  for (const line of text.split('\n')) {
    const said = line.trim()
    if (said === '') {
      // A list with a gap between its lines is still one list.
      if (open?.kind === 'p' || open?.kind === 'table') open = undefined
      continue
    }
    if (/^\|.*\S/.test(said)) {
      if (open?.kind !== 'table') blocks.push((open = { kind: 'table', lines: [] }))
      open.lines.push(said)
      continue
    }
    const [, dot, number, item] = /^(?:([-*•])|(\d{1,2})[.)])\s+(.+)$/.exec(said) ?? []
    const kind = dot !== undefined ? 'ul' : number !== undefined ? 'ol' : 'p'
    if (open?.kind !== kind) blocks.push((open = { kind, lines: [] }))
    open.lines.push(item ?? said.replace(/^#{1,6}\s+(.+)$/, '**$1**'))
  }
  return blocks
}

const cellsOf = (row: string): string[] => row.replace(/^\||\|$/g, '').split('|').map((cell) => cell.replaceAll('**', '').trim())
/** The line under the headings, whole or still being written. */
const RULE = /^[|\s:-]+$/

/** Its headings are the first line, whichever way it drew the line under them. */
export function tableOf(lines: readonly string[]): { readonly heads: readonly string[]; readonly rows: readonly (readonly string[])[] } {
  const [heads = [], ...rows] = lines.filter((line) => !RULE.test(line)).map(cellsOf)
  // A row it left short, or has not finished, is as wide as the rest.
  return { heads, rows: rows.map((row) => heads.map((_, at) => row[at] ?? '')) }
}

export function Answer({ text }: { readonly text: string }) {
  const { strings } = useCompany()
  return (
    <div className="space-y-2 text-[15px] leading-relaxed [overflow-wrap:anywhere]">
      {blocksOf(text).map(({ kind, lines }, at) => {
        if (kind === 'p') return <p key={at} className="whitespace-pre-line">{bold(lines.join('\n'))}</p>
        if (kind === 'table') {
          const { heads, rows } = tableOf(lines)
          return <Table key={at} label={strings.assistant.tableIs} heads={heads} rows={rows.map((row) => row.map((cell) => ({ text: cell, at: 0 })))} />
        }
        const List = kind
        return (
          <List key={at} className={`space-y-1 ps-5 ${kind === 'ul' ? 'list-disc' : 'list-decimal'}`}>
            {lines.map((line, index) => (
              <li key={index}>{bold(line)}</li>
            ))}
          </List>
        )
      })}
    </div>
  )
}
