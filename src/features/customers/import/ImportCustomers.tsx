/**
 * Customers from a spreadsheet: choose it, see who is new, add them.
 *
 * Nothing is written until the person has seen which column is which and how
 * many are new. Whoever is here already is left exactly as they are, so doing
 * it twice, or again after a failure, adds nobody twice.
 */
import { useMemo, useRef, useState } from 'react'

import { useCompany } from '../../../app/context'
import type { Customer } from '../../../data/repositories'
import { format } from '../../../domain/locale/data/strings'
import { Sheet, SheetHead } from '../../../ui'
import { inTime } from '../../../web/inTime'
import { type ColumnMapping, IMPORT_FIELDS, guessMapping, isMappable, type ParsedCsv, toCandidates } from './csv'
import { plan } from './dedupe'
import { readList } from './read'

const READING_MS = 20_000
const SHOWN = 5

export interface ImportCustomersProps {
  readonly customers: readonly Customer[]
  /** Adds them all, saying how many are in so far. */
  readonly onAdd: (fresh: readonly Omit<Customer, 'id' | 'companyId'>[], added: (count: number) => void) => Promise<void>
}

export function ImportCustomers({ customers, onAdd }: ImportCustomersProps) {
  const { strings } = useCompany()
  const s = strings.customers
  const file = useRef<HTMLInputElement>(null)
  const [list, setList] = useState<ParsedCsv | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [adding, setAdding] = useState<number | null>(null)
  const [said, setSaid] = useState<{ readonly text: string; readonly bad: boolean } | null>(null)

  const found = useMemo(
    () => (list === null || mapping === null || !isMappable(mapping) ? null : plan(toCandidates(list, mapping), customers)),
    [list, mapping, customers],
  )
  const fresh = (found?.rows ?? []).filter(({ verdict }) => verdict.kind === 'new').map(({ candidate }) => candidate)
  const close = (): void => {
    setList(null)
    setAdding(null)
  }

  const read = async (chosen: File): Promise<void> => {
    setSaid(null)
    const parsed = await inTime(readList(chosen, (column) => format(s.importColumn, { number: String(column) })), READING_MS)
    if (parsed === null) return setSaid({ text: s.importUnreadable, bad: true })
    setMapping(guessMapping(parsed.headers))
    setList(parsed)
  }

  const add = async (): Promise<void> => {
    setAdding(0)
    try {
      await onAdd(fresh.map((row) => ({ kind: 'company', labels: [], ...row })), setAdding)
      setSaid({ text: format(s.imported, { count: String(fresh.length) }), bad: false })
    } catch {
      setSaid({ text: s.importStopped, bad: true })
    }
    close()
  }

  return (
    <>
      <button type="button" onClick={() => file.current?.click()} className="glass-pill tap-scale min-h-tap rounded-full px-4 text-xs font-semibold text-brand-ink">
        {s.importList}
      </button>
      <input
        ref={file}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label={s.importList}
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          // Cleared, so choosing the same file again still counts.
          event.target.value = ''
          if (chosen !== undefined) void read(chosen).catch(() => setSaid({ text: s.importUnreadable, bad: true }))
        }}
      />
      {said !== null && (
        <p role={said.bad ? 'alert' : 'status'} className={`mt-2 w-full text-xs font-medium ${said.bad ? 'text-status-bad' : ''}`}>
          {said.text}
        </p>
      )}
      {list !== null && mapping !== null && (
        <Sheet label={s.importList} {...(adding === null ? { onDismiss: close } : {})}>
          <SheetHead title={s.importList} close={strings.common.cancel} onClose={close} />
          <p className="mt-1 text-xs opacity-70">{s.importWhich}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {IMPORT_FIELDS.map((field) => (
              <label key={field} className="min-w-0 text-xs font-medium">
                {s[field]}
                <select
                  value={mapping[field] ?? ''}
                  disabled={adding !== null}
                  onChange={(event) => setMapping({ ...mapping, [field]: event.target.value === '' ? null : Number(event.target.value) })}
                  className="recessed mt-1 min-h-tap w-full rounded-lg px-3 text-sm"
                >
                  <option value="">{s.importNone}</option>
                  {list.headers.map((heading, column) => (
                    <option key={column} value={column}>
                      {heading}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {found === null ? (
            <p className="mt-4 text-sm font-medium">{s.importNeedsName}</p>
          ) : (
            <>
              <p className="mt-4 text-sm font-semibold">{format(s.importNew, { count: String(found.toCreate) })}</p>
              <ul className="mt-1 space-y-1 text-xs">
                {fresh.slice(0, SHOWN).map((row, at) => (
                  <li key={at} className="truncate">
                    {[row.name, row.phone, row.email, row.address].filter((part) => part !== undefined).join(' · ')}
                  </li>
                ))}
                {fresh.length > SHOWN && <li className="opacity-70">{format(s.importMore, { count: String(fresh.length - SHOWN) })}</li>}
              </ul>
              {found.duplicates > 0 && <p className="mt-2 text-xs opacity-70">{format(s.importHere, { count: String(found.duplicates) })}</p>}
              {found.unusable > 0 && <p className="mt-1 text-xs opacity-70">{format(s.importNameless, { count: String(found.unusable) })}</p>}
            </>
          )}
          {fresh.length > 0 && (
            <button
              type="button"
              disabled={adding !== null}
              onClick={() => void add()}
              className="raised tap-scale mt-4 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
            >
              {adding === null ? format(s.importDo, { count: String(fresh.length) }) : format(s.importing, { done: String(adding), count: String(fresh.length) })}
            </button>
          )}
        </Sheet>
      )}
    </>
  )
}
