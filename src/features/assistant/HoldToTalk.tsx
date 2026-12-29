/**
 * Tap once to start and once to stop, or hold it down. The words land in the
 * box, to be put right before anything is sent.
 */
import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { Icon } from '../../ui'
import { CaptureError, type CaptureRefusal, type SpeechPort } from '../capture/port'

/** Shorter than this was a tap, however slow a finger: they are still talking. */
const A_TAP_MS = 800

type At = 'quiet' | 'starting' | 'listening' | 'hearing'

export function HoldToTalk({ speech, onHeard, disabled }: { speech: SpeechPort; onHeard: (text: string) => void; disabled: boolean }) {
  const { strings, profile } = useCompany()
  const [can, setCan] = useState(false)
  const [at, setAt] = useState<At>('quiet')
  const [why, setWhy] = useState<CaptureRefusal | null>(null)
  const [words, setWords] = useState('')
  const pressed = useRef(0)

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
    setWords('')
    setAt('starting')
    try {
      const { text } = await speech.listen({
        locale: profile.locale,
        onListening: () => {
          // Held from when it could hear, and not from when it was pressed.
          if (pressed.current !== 0) pressed.current = Date.now()
          setAt('listening')
        },
        onWords: setWords,
      })
      onHeard(text)
      setAt('quiet')
    } catch (cause) {
      refuse(cause)
    }
  }
  const press = (): void => {
    if (at === 'listening') return finish()
    if (at !== 'quiet') return
    pressed.current = Date.now()
    void listen()
  }
  const release = (): void => {
    if (pressed.current === 0) return
    const held = Date.now() - pressed.current
    pressed.current = 0
    // Let go before the microphone was on: nothing has been said yet, so it goes on listening.
    if (held >= A_TAP_MS && at === 'listening') finish()
  }
  const finish = (): void => {
    setAt('hearing')
    void speech.stop()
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
      {(say !== null || why !== null) && (
        <div role="status" className="order-first w-full px-2 text-xs">
          {say !== null && <p className="font-medium">{say}</p>}
          {why !== null && <p>{c.why[why] ?? c.why['engine_failed']}</p>}
          {say !== null && words !== '' && <p className="opacity-70">{words}</p>}
        </div>
      )}
    </>
  )
}
