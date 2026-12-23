/**
 * Settings → Data & sync: whether pictures go to Google, and how many have.
 *
 * Not there at all without a server that can do it: a switch for something
 * that does not work is a dead button. The count is the owner's way of seeing
 * the free thousand run down; past it nothing is sent, so nothing is charged.
 */
import { useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import type { ReadsUsed } from '../../data/pictureReader'
import { format } from '../../domain/locale/data/strings'
import { onlineReader, readsOnline, setReadsOnline } from '../capture/online'

export function ReadOnline() {
  const { strings } = useCompany()
  const reader = onlineReader()
  const [used, setUsed] = useState<ReadsUsed | 'asking' | 'unknown'>('asking')
  const [on, setOn] = useState(readsOnline)
  useEffect(() => {
    if (reader === null) return
    let here = true
    void reader.used().then(
      (answer) => here && setUsed(answer),
      () => here && setUsed('unknown'),
    )
    return () => {
      here = false
    }
  }, [reader])

  if (reader === null || used === 'asking' || (used !== 'unknown' && !used.ready)) return null
  const s = strings.dataSync
  const share = used === 'unknown' || used.limit === 0 ? 0 : Math.min(1, used.used / used.limit)
  const counted =
    used === 'unknown'
      ? s.readOnlineUnknown
      : format(used.used >= used.limit ? s.readOnlineSpent : s.readOnlineCount, {
          used: used.used.toLocaleString(),
          limit: used.limit.toLocaleString(),
        })
  return (
    <div className="glass rounded-2xl p-4">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => {
          setReadsOnline(!on)
          setOn(!on)
        }}
        className="flex min-h-tap w-full items-center justify-between gap-3 text-start text-sm font-semibold"
      >
        {s.readOnline}
        <span
          aria-hidden
          className={`grid h-6 w-10 shrink-0 items-center rounded-full px-0.5 motion-safe:transition-colors ${on ? 'bg-status-good' : 'bg-ink/20'}`}
        >
          <span className={`block size-5 rounded-full bg-surface motion-safe:transition-transform ${on ? 'translate-x-4' : ''}`} />
        </span>
      </button>
      <p className="mt-1 text-xs opacity-70">{s.readOnlineWhat}</p>
      <p className="mt-3 text-xs font-medium tabular-nums">{counted}</p>
      {used !== 'unknown' && (
        <div aria-hidden className="recessed mt-1 h-1.5 overflow-hidden rounded-full">
          <div
            className={`h-full rounded-full ${share >= 0.9 ? 'bg-status-warn' : 'bg-brand'}`}
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </div>
  )
}
