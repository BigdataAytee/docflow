/** The chats before this one, to be gone back to and carried on (owner, 30 Dec 2026): a panel at the side, always there on a wide screen. */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { type ChatLine, chatLines } from '../../data/chats'
import { addDays, localDay, todayIso } from '../../domain/dates/calendar'
import { SheetHead, useFocusOnOpen } from '../../ui'
import { useCompany } from '../context'

interface RecentProps {
  readonly current: string
  /** Goes up each time one is put away. */
  readonly kept: number
  readonly onOpen: (id: string) => void
}

function List({ current, kept, onOpen }: RecentProps) {
  const { companyId, strings, showDate } = useCompany()
  const [lines, setLines] = useState<readonly ChatLine[] | null>(null)
  const s = strings.assistant.recent
  useEffect(() => {
    let isHere = true
    void chatLines(companyId).then((found) => isHere && setLines(found))
    return () => {
      isHere = false
    }
  }, [companyId, kept])
  if (lines === null) return null
  if (lines.length === 0) return <p className="mt-3 text-sm opacity-70">{s.none}</p>
  const today = todayIso()
  const dayOf = (at: string): string => {
    const day = localDay(at)
    return day === today ? s.today : day === addDays(today, -1) ? s.yesterday : showDate(day)
  }
  return (
    <>
      <ul className="mt-2 space-y-1">
        {lines.map((line, at) => {
          const day = dayOf(line.at)
          const before = lines[at - 1]
          return (
            <li key={line.id}>
              {(before === undefined || dayOf(before.at) !== day) && <h3 className="px-3 pt-3 pb-1 text-xs font-semibold opacity-70">{day}</h3>}
              <button
                type="button"
                aria-current={line.id === current ? 'true' : undefined}
                onClick={() => onOpen(line.id)}
                className={`tap-scale block min-h-tap w-full rounded-xl px-3 py-2 text-start ${line.id === current ? 'bg-brand-tint' : 'bg-ink/5'}`}
              >
                <span className="block truncate text-sm font-semibold">{line.about ?? line.said}</span>
                {line.about !== undefined && <span className="block truncate text-xs opacity-70">{line.said}</span>}
                {line.id === current && <span className="sr-only">{s.now}</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="px-3 pt-3 text-xs opacity-70">{s.what}</p>
    </>
  )
}

/** Beside the chat, where there is room for both. */
export function RecentBeside(props: RecentProps) {
  const { strings } = useCompany()
  const { title } = strings.assistant.recent
  return (
    <aside aria-label={title} className="glass-solid fixed bottom-28 start-4 top-36 z-10 hidden w-64 overflow-y-auto rounded-2xl p-3 xl:block">
      <h2 className="px-3 text-sm font-semibold">{title}</h2>
      <List {...props} />
    </aside>
  )
}

export function RecentPanel({ onClose, ...props }: RecentProps & { readonly onClose: () => void }) {
  const { strings } = useCompany()
  const panel = useFocusOnOpen<HTMLElement>()
  const { title, close } = strings.assistant.recent
  return createPortal(
    <div
      className="scrim fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <section ref={panel} tabIndex={-1} className="glass-solid h-full w-[min(20rem,86vw)] overflow-y-auto rounded-e-3xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] outline-none">
        <SheetHead title={title} close={close} onClose={onClose} />
        <List {...props} />
      </section>
    </div>,
    document.body,
  )
}
