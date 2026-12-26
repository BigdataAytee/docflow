/** Pointing the camera at a barcode. Closing it is typing the item instead. */
import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { Sheet, SheetHead, Skeleton } from '../../ui'
import { cameraRefused, watchForCode } from '../../web/barcode'

export interface ScanCodeProps {
  readonly onCode: (code: string) => void
  readonly onClose: () => void
  readonly watch?: typeof watchForCode
}

export function ScanCode({ onCode, onClose, watch = watchForCode }: ScanCodeProps) {
  const { strings } = useCompany()
  const s = strings.items
  const video = useRef<HTMLVideoElement>(null)
  const told = useRef(onCode)
  told.current = onCode
  const [state, setState] = useState<'opening' | 'looking' | 'refused' | 'failed'>('opening')

  const [attempt, setAttempt] = useState(1)

  useEffect(() => {
    const stop = new AbortController()
    setState('opening')
    watch(video.current!, stop.signal, () => setState('looking')).then(
      (code) => !stop.signal.aborted && told.current(code),
      (cause: unknown) => !stop.signal.aborted && setState(cameraRefused(cause) ? 'refused' : 'failed'),
    )
    return () => stop.abort()
  }, [attempt, watch])

  const stopped = state === 'refused' || state === 'failed'
  return (
    <Sheet label={s.scan} onDismiss={onClose}>
      <SheetHead title={s.scan} close={strings.common.cancel} onClose={onClose} />
      <div className="relative mt-3 aspect-video overflow-hidden rounded-2xl" hidden={stopped}>
        <video ref={video} muted playsInline aria-label={s.scanView} className="h-full w-full object-cover" />
        {state === 'opening' && <Skeleton className="absolute inset-0 h-full w-full" label={strings.common.loading} />}
      </div>
      {stopped ? (
        <>
          <p role="alert" className="mt-3 text-sm">
            {state === 'refused' ? s.cameraRefused : s.cameraFailed}
          </p>
          <button type="button" onClick={() => setAttempt(attempt + 1)} className="glass-pill tap-scale mt-3 min-h-tap w-full rounded-full px-4 text-sm font-semibold text-brand-ink">
            {strings.common.retry}
          </button>
        </>
      ) : (
        <p className="mt-3 text-sm opacity-70">{s.scanHint}</p>
      )}
    </Sheet>
  )
}
