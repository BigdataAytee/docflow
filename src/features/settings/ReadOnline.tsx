/**
 * Settings → Data & sync: whether pictures are sent to have their details read.
 * Not there without an account, where nothing is ever sent. What is left of the
 * day is on the assistant's card: it is one allowance.
 */
import { useEffect, useState } from 'react'

import { useCompany } from '../../app/context'
import { NotReadOnline, type ReaderStanding } from '../../data/pictureReader'
import { businessReads, onlineReader, readsOnline, setReadsOnline } from '../capture/online'

function Switch({ on, label, disabled = false, onTurn }: { readonly on: boolean; readonly label: string; readonly disabled?: boolean; readonly onTurn: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onTurn}
      className="flex min-h-tap w-full items-center justify-between gap-3 text-start text-sm font-semibold"
    >
      {label}
      <span
        aria-hidden
        className={`grid h-6 w-10 shrink-0 items-center rounded-full px-0.5 motion-safe:transition-colors ${on ? 'bg-status-good' : 'bg-ink/20'}`}
      >
        <span className={`block size-5 rounded-full bg-surface motion-safe:transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  )
}

export function ReadOnline() {
  const { strings } = useCompany()
  const reader = onlineReader()
  const [standing, setStanding] = useState<ReaderStanding | 'asking' | 'unknown'>('asking')
  const [on, setOn] = useState(readsOnline)
  const [changing, setChanging] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (reader === null) return
    let here = true
    void reader.standing().then(
      (answer) => here && setStanding(answer),
      () => here && setStanding('unknown'),
    )
    return () => {
      here = false
    }
  }, [reader])

  if (reader === null || standing === 'asking') return null
  const s = strings.dataSync
  const everyone = standing === 'unknown' || standing.on
  const owner = standing !== 'unknown' && standing.owner
  const turn = (next: boolean): void => {
    setChanging(true)
    setProblem(null)
    void reader
      .turn(next)
      .then(
        (answer) => {
          businessReads(next)
          setStanding(answer)
        },
        (cause: unknown) => setProblem(cause instanceof NotReadOnline && cause.reason === 'unreachable' ? 'unreachable' : 'failed'),
      )
      .finally(() => setChanging(false))
  }
  return (
    <div className="glass rounded-2xl p-4">
      {everyone && (
        <Switch
          on={on}
          label={s.readOnline}
          onTurn={() => {
            setReadsOnline(!on)
            setOn(!on)
          }}
        />
      )}
      {!everyone && !owner && <p className="text-sm font-semibold">{s.readOnlineOff}</p>}
      {(everyone || owner) && <p className="mt-1 text-xs opacity-70">{s.readOnlineWhat}</p>}
      {owner && (
        <div className="mt-2">
          <Switch on={everyone} label={s.readOnlineAll} disabled={changing} onTurn={() => turn(!everyone)} />
          <p className="mt-1 text-xs opacity-70">{s.readOnlineAllWhat}</p>
        </div>
      )}
      {problem !== null && (
        <p role="alert" className="mt-2 text-xs font-medium">
          {strings.assistant.problems[problem]}
        </p>
      )}
    </div>
  )
}
