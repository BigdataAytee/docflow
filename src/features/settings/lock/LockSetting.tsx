/** Settings → Data & sync: the lock's switch. Not there on a device with no lock of its own. */
import { useEffect, useState } from 'react'

import { useCompany } from '../../../app/context'
import { deviceLock } from './device'
import { keepLock, lockSettings } from './kept'
import type { Authenticator } from './lock'

export function LockSetting({ device = deviceLock }: { readonly device?: Authenticator }) {
  const s = useCompany().strings.lock
  const [settings, setSettings] = useState(lockSettings)
  const [there, setThere] = useState(settings.keyId !== null)
  const [asking, setAsking] = useState(false)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    let here = true
    void device.available().then((yes) => here && yes && setThere(true))
    return () => {
      here = false
    }
  }, [device])
  if (!there) return null

  const on = settings.keyId !== null
  const turn = async (): Promise<void> => {
    setRefused(false)
    setAsking(true)
    // Asked for once now, so nobody is locked behind something that does not work.
    const keyId = on ? null : await device.enrol()
    setAsking(false)
    if (!on && keyId === null) return setRefused(true)
    const next = { ...settings, keyId }
    keepLock(next)
    setSettings(next)
  }
  return (
    <div className="glass rounded-2xl p-4">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={asking}
        onClick={() => void turn()}
        className="flex min-h-tap w-full items-center justify-between gap-3 text-start text-sm font-semibold"
      >
        {s.setting}
        <span
          aria-hidden
          className={`grid h-6 w-10 shrink-0 items-center rounded-full px-0.5 motion-safe:transition-colors ${on ? 'bg-status-good' : 'bg-ink/20'}`}
        >
          <span className={`block size-5 rounded-full bg-surface motion-safe:transition-transform ${on ? 'translate-x-4' : ''}`} />
        </span>
      </button>
      <p className="mt-1 text-xs opacity-70">{s.settingWhat}</p>
      {refused && (
        <p role="alert" className="mt-2 text-xs font-medium">
          {s.notSet}
        </p>
      )}
    </div>
  )
}
