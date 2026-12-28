/**
 * "My settings": what the owner wants from the assistant every time, in their
 * own words. Kept for the business beside its switch, in the Worker.
 */
import { useState } from 'react'

import { stands, useAssistant } from '../../app/assistant/connect'
import { useCompany } from '../../app/context'
import { Sheet, SheetHead } from '../../ui'

/** As long as the Worker takes: `MAX_TOLD`. */
const MOST = 2_000

export function MySettings({ onClose }: { readonly onClose: () => void }) {
  const { strings } = useCompany()
  const { assistant, standing } = useAssistant()
  const s = strings.assistant.mine
  const kept = standing?.told ?? ''
  const [words, setWords] = useState(kept)
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready')
  const owner = standing?.owner === true
  const save = (): void => {
    if (assistant === null) return
    setState('saving')
    assistant.tell(words.trim()).then(
      (next) => {
        stands(next)
        onClose()
      },
      () => setState('failed'),
    )
  }
  return (
    <Sheet label={s.title} {...(words.trim() === kept ? { onDismiss: onClose } : {})}>
      <SheetHead title={s.title} close={strings.common.cancel} onClose={onClose} />
      <p className="mt-1 text-sm opacity-70">{owner ? s.what : s.owner}</p>
      <textarea
        value={words}
        rows={7}
        maxLength={MOST}
        readOnly={!owner}
        aria-label={s.title}
        placeholder={s.placeholder}
        onChange={(event) => setWords(event.target.value)}
        className="recessed mt-3 w-full resize-none rounded-2xl px-4 py-3 text-[15px]"
      />
      {owner && (
        <>
          <ul aria-label={s.ideas} className="mt-2 flex flex-wrap gap-2">
            {s.examples
              .filter((example) => !words.includes(example))
              .map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => setWords((before) => (before.trim() === '' ? example : `${before.trimEnd()}\n${example}`).slice(0, MOST))}
                    className="tap-scale min-h-tap rounded-full bg-ink/5 px-4 text-start text-[13px] font-medium"
                  >
                    + {example}
                  </button>
                </li>
              ))}
          </ul>
          {state === 'failed' && (
            <p role="alert" className="mt-2 text-sm font-medium">
              {s.failed}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={state === 'saving' || words.trim() === kept}
            className="raised tap-scale mt-4 min-h-tap w-full rounded-xl bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-40"
          >
            {state === 'saving' ? strings.assistant.saving : s.save}
          </button>
        </>
      )}
    </Sheet>
  )
}
