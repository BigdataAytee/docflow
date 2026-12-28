/** On every screen, only when it is so: old records shown, or a change the account would not take. */
import { useState } from 'react'

import { format } from '../domain/locale/data/strings'
import { useCompany } from './context'
import { partOf, useWaiting } from './nearby'
import { useAppData } from './store'
import { TryAgain } from './Unavailable'

const STRIP = 'flex flex-wrap items-center gap-3 bg-status-warn-tint px-4 py-2 text-xs text-status-warn'

export function NearNotice() {
  const { strings, showDate, repositories } = useCompany()
  const { asOf, unreached } = useAppData()
  const { failed } = useWaiting()
  const [sure, setSure] = useState(false)
  const what = [...new Set(failed.map(({ change }) => strings.unavailable.parts[partOf(change.table)]))].join(', ')
  return (
    <>
      {asOf !== null && unreached && (
        <div role="status" className={STRIP}>
          <span className="min-w-[10rem] flex-1">{format(strings.sync.asOf, { when: whenOf(asOf, showDate) })}</span>
          <TryAgain />
        </div>
      )}
      {failed.length > 0 && (
        <div role="alert" className={STRIP}>
          <span className="min-w-[10rem] flex-1">{format(strings.sync.refused, { what })}</span>
          <button type="button" onClick={() => repositories.waiting?.retry()} className="min-h-tap shrink-0 rounded-full bg-brand px-5 text-sm font-semibold text-white">
            {strings.common.retry}
          </button>
          {/* Twice, because what was typed goes with it. */}
          <button type="button" onClick={() => (sure ? repositories.waiting?.drop() : setSure(true))} className="min-h-tap shrink-0 rounded-full px-3 text-sm font-semibold">
            {sure ? strings.sync.leaveOutSure : strings.sync.leaveOut}
          </button>
        </div>
      )}
    </>
  )
}

/** The day, and the time on it, as this device tells it. */
function whenOf(at: string, showDate: (day: string) => string): string {
  const then = new Date(at)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${showDate(`${then.getFullYear()}-${two(then.getMonth() + 1)}-${two(then.getDate())}`)}, ${two(then.getHours())}:${two(then.getMinutes())}`
}
