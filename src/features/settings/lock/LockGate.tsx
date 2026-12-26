/**
 * What stands in front of the app while it is locked.
 *
 * Opened from cold, nothing behind it is drawn at all. Come back to after a
 * while, the screen stays as it was, out of sight and out of reach, because
 * there may be a document half typed on it.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useCompany } from '../../../app/context'
import { useFocusOnOpen } from '../../../ui'
import { deviceLock } from './device'
import { keepLock, lockSettings } from './kept'
import { type Authenticator, attemptUnlock, shouldLock } from './lock'

export function LockGate({ children, device = deviceLock }: { readonly children: ReactNode; readonly device?: Authenticator }) {
  const [locked, setLocked] = useState(() => shouldLock(lockSettings(), null, Date.now()))
  const [opened, setOpened] = useState(!locked)
  const hiddenAt = useRef<number | null>(null)

  useEffect(() => {
    const seen = (): void => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current !== null && shouldLock(lockSettings(), hiddenAt.current, Date.now())) setLocked(true)
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [])

  return (
    <>
      {opened && children}
      {locked && (
        <LockScreen
          device={device}
          onOpen={() => {
            setOpened(true)
            setLocked(false)
          }}
        />
      )}
    </>
  )
}

function LockScreen({ device, onOpen }: { readonly device: Authenticator; readonly onOpen: () => void }) {
  const { strings } = useCompany()
  const s = strings.lock
  const panel = useFocusOnOpen<HTMLElement>()
  const [asking, setAsking] = useState(false)
  const [refused, setRefused] = useState(false)

  // Sheets are drawn beside the app and not in it, so each is put out of reach.
  useEffect(() => {
    const mine = panel.current
    const others = [...document.body.children].filter((node) => !node.contains(mine) && !node.hasAttribute('inert'))
    for (const node of others) node.setAttribute('inert', '')
    return () => others.forEach((node) => node.removeAttribute('inert'))
  }, [panel])

  const open = async (anew: boolean): Promise<void> => {
    setAsking(true)
    setRefused(false)
    const { outcome, settings } = await attemptUnlock(device, lockSettings(), anew)
    if (settings !== undefined) keepLock(settings)
    if (outcome !== 'refused') return onOpen()
    setAsking(false)
    setRefused(true)
  }

  return createPortal(
    <section
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={s.locked}
      className="fixed inset-0 z-[100] grid place-items-center bg-page p-6 text-center outline-none"
    >
      <div className="w-full max-w-xs">
        <h1 className="text-lg font-bold">{s.locked}</h1>
        <p className="mt-1 text-sm opacity-70">{s.how}</p>
        <button
          type="button"
          disabled={asking}
          onClick={() => void open(false)}
          className="raised tap-scale mt-5 min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
        >
          {s.open}
        </button>
        {refused && (
          <>
            <p role="alert" className="mt-4 text-xs font-medium">
              {s.refused}
            </p>
            <button type="button" onClick={() => void open(true)} className="mt-1 min-h-tap text-xs font-semibold text-brand-ink underline">
              {s.another}
            </button>
          </>
        )}
      </div>
    </section>,
    document.body,
  )
}
