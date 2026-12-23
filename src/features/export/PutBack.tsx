/**
 * "Put a backup back": the other half of saving one (Rule #6).
 *
 * Offered on the first screen of a new phone or browser, which is where
 * somebody who has lost the old one is standing, and in Settings while there
 * is nothing here yet. The file is read and counted before anything is
 * written, and the person sees those counts first.
 */

import { useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import type { AllRecords } from '../../data/repositories'
import { localDay } from '../../domain/dates/calendar'
import { format } from '../../domain/locale/data/strings'
import { Sheet, SheetHead } from '../../ui'
import type { Archive } from './archive'
import { readArchive } from './restore'

export interface PutBackProps {
  readonly className: string
  readonly putBack: (records: AllRecords) => Promise<void>
  readonly onDone: () => void
}

export function PutBack({ className, putBack, onDone }: PutBackProps) {
  const { strings, showDate } = useCompany()
  const s = strings.dataSync
  const file = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<Archive | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const read = async (chosen: File): Promise<void> => {
    setProblem(null)
    const { archive, newer } = readArchive(await chosen.text())
    if (archive === undefined) setProblem(newer ? s.putBackNewer : s.putBackUnreadable)
    else setFound(archive)
  }

  const write = async (archive: Archive): Promise<void> => {
    setBusy(true)
    try {
      await putBack(archive)
      setFound(null)
      onDone()
    } catch (cause) {
      setFound(null)
      setProblem(format(s.putBackFailed, { reason: cause instanceof Error ? cause.message : String(cause) }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => file.current?.click()}>
        {s.putBack}
      </button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0]
          // Cleared, so choosing the same file again still counts.
          event.target.value = ''
          if (chosen !== undefined) void read(chosen).catch(() => setProblem(s.putBackUnreadable))
        }}
      />
      {problem !== null && (
        <p role="alert" className="mt-2 text-xs font-medium text-status-bad">
          {problem}
        </p>
      )}
      {found !== null && (
        <Sheet label={s.putBackAsk} onDismiss={() => setFound(null)}>
          <SheetHead title={s.putBackAsk} close={strings.common.cancel} onClose={() => setFound(null)} />
          <p className="mt-1 text-sm font-semibold">{found.company?.name}</p>
          <p className="mt-1 text-xs leading-relaxed opacity-70">
            {format(s.putBackHolds, {
              date: showDate(localDay(found.meta.exportedAt)),
              customers: String(found.customers.length),
              documents: String(found.documents.length),
              payments: String(found.payments.length),
            })}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void write(found)}
            className="raised tap-scale mt-4 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
          >
            {busy ? strings.common.loading : s.putBackDo}
          </button>
        </Sheet>
      )}
    </>
  )
}
