/**
 * Hold to talk, or tap once to start and once to stop. The words land in the
 * box, to be put right before anything is sent. They are worked out on this
 * device, like everywhere else in the app: the recording goes nowhere.
 */
import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { DOCUMENT_TYPES } from '../../../supabase/functions/assistant/tools'
import { format } from '../../domain/locale/data/strings'
import { label } from '../../domain/locale/profile'
import { Icon } from '../../ui'
import { CaptureError, type CaptureRefusal, type SpeechPort } from '../capture/port'

/** Shorter than this was a tap, and they are still talking. */
const A_TAP_MS = 350

type At = 'quiet' | 'starting' | 'listening' | 'hearing'

export function HoldToTalk({ speech, onHeard, disabled }: { speech: SpeechPort; onHeard: (text: string) => void; disabled: boolean }) {
  const { strings, profile } = useCompany()
  const [can, setCan] = useState(false)
  const [at, setAt] = useState<At>('quiet')
  const [why, setWhy] = useState<CaptureRefusal | null>(null)
  const [getting, setGetting] = useState<number | 'offered' | null>(null)
  const pressed = useRef(0)
  const letGo = useRef(false)

  useEffect(() => {
    let here = true
    void speech.availability().then(
      (answer) => here && setCan(answer.ok),
      () => undefined,
    )
    return () => {
      here = false
      speech.cancel?.()
    }
  }, [speech])
  if (!can) return null

  const refuse = (cause: unknown): void => {
    const refusal = cause instanceof CaptureError ? cause.refusal : 'engine_failed'
    setWhy(refusal === 'cancelled' ? null : refusal)
    setAt('quiet')
  }
  const listen = async (): Promise<void> => {
    setWhy(null)
    letGo.current = false
    setAt('starting')
    try {
      if ((await speech.download?.held()) === false) {
        setGetting('offered')
        setAt('quiet')
        return
      }
      const { text } = await speech.listen({
        locale: profile.locale,
        words: DOCUMENT_TYPES.map((type) => label(profile, type)),
        // Let go while the browser was still asking about the microphone.
        onListening: () => (letGo.current ? void speech.stop() : setAt('listening')),
        onHeard: () => setAt('hearing'),
      })
      onHeard(text)
      setAt('quiet')
    } catch (cause) {
      refuse(cause)
    }
  }
  const press = (): void => {
    if (at === 'listening') return void speech.stop()
    if (at !== 'quiet') return
    pressed.current = Date.now()
    void listen()
  }
  const release = (): void => {
    if (pressed.current === 0) return
    const held = Date.now() - pressed.current
    pressed.current = 0
    if (held < A_TAP_MS) return
    letGo.current = true
    if (at === 'listening') void speech.stop()
  }
  const download = (): void => {
    setGetting(0)
    speech.download?.fetch(setGetting).then(
      () => setGetting(null),
      (cause: unknown) => {
        setGetting('offered')
        refuse(cause)
      },
    )
  }

  const c = strings.capture
  const say = at === 'listening' ? strings.assistant.listening : at === 'hearing' ? strings.assistant.hearing : at === 'starting' ? c.getting : null
  return (
    <>
      <button
        type="button"
        aria-label={strings.assistant.talk}
        title={strings.assistant.talk}
        aria-pressed={at === 'listening'}
        disabled={disabled}
        onPointerDown={(event) => event.button === 0 && press()}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return
          event.preventDefault()
          press()
        }}
        onKeyUp={(event) => (event.key === ' ' || event.key === 'Enter') && release()}
        // A screen reader presses with a click alone, and there is no letting go in one.
        onClick={(event) => event.detail === 0 && press()}
        className={`tap-scale grid size-11 shrink-0 touch-none select-none place-items-center rounded-full disabled:opacity-40 ${at === 'listening' ? 'bg-status-bad text-white' : 'bg-ink/5'}`}
      >
        <Icon name="microphone" size={1.15} />
      </button>
      {(say !== null || why !== null || getting !== null) && (
        <div role="status" className="order-first w-full px-2 text-xs">
          {say !== null && <p className="font-medium">{say}</p>}
          {why !== null && <p>{c.why[why] ?? c.why['engine_failed']}</p>}
          {getting !== null && (
            <div className="space-y-2 py-1">
              <p>{format(c.getWhy, { size: Math.ceil((speech.download?.bytes ?? 0) / 1_000_000) })}</p>
              {getting === 'offered' ? (
                <button type="button" onClick={download} className="raised tap-scale min-h-tap rounded-full bg-surface px-4 font-semibold">
                  {c.getIt}
                </button>
              ) : (
                <progress className="h-2 w-full" max={1} value={getting} aria-label={c.getTitle} />
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
