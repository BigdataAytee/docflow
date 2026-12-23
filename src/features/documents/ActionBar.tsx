/**
 * The buttons of a saved document: one main one, at most two more, and More
 * (§G, Rule #1). Everything else on the page is something to read.
 */

import { useState } from 'react'

import { Sheet } from '../../ui'
import type { UiStrings } from '../../domain/locale/data/strings'
import type { ActionId, DocumentActions } from './actions'

export interface ActionBarProps {
  readonly actions: DocumentActions
  readonly labels: Readonly<Record<ActionId, string>>
  readonly strings: UiStrings
  readonly onAction: (id: ActionId) => void
}

const RISKY: readonly ActionId[] = ['cancel', 'delete_draft']

export function ActionBar({ actions, labels, strings, onAction }: ActionBarProps) {
  const [more, setMore] = useState(false)
  const [first, ...rest] = actions.main
  const s = strings.savedDocument
  const pill = (id: ActionId) =>
    `doc-action tap-scale min-h-tap flex-1 basis-[6.5rem] rounded-full px-3 text-[13px] font-semibold ${
      RISKY.includes(id) ? 'text-status-bad' : 'text-brand-ink'
    }`

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={s.actions} data-action-bar>
      {first !== undefined && (
        <button
          type="button"
          onClick={() => onAction(first)}
          className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
        >
          {labels[first]}
        </button>
      )}
      {rest.map((id) => (
        <button key={id} type="button" onClick={() => onAction(id)} className={pill(id)}>
          {labels[id]}
        </button>
      ))}
      {actions.more.length > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMore(true)}
          className="doc-action tap-scale min-h-tap flex-1 basis-[6.5rem] rounded-full px-3 text-[13px] font-semibold text-brand-ink"
        >
          {s.more}
        </button>
      )}
      {more && (
        <Sheet label={s.more} onDismiss={() => setMore(false)}>
          <div className="flex flex-col gap-2">
            {actions.more.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMore(false)
                  onAction(id)
                }}
                className={`doc-action tap-scale min-h-tap w-full rounded-2xl px-4 text-start text-sm font-semibold ${
                  RISKY.includes(id) ? 'text-status-bad' : ''
                }`}
              >
                {labels[id]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMore(false)}
              className="min-h-tap w-full rounded-2xl px-4 text-sm font-medium opacity-70"
            >
              {strings.common.close}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
