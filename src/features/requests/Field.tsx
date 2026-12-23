/**
 * ONE DETAIL OF AN ENQUIRY: shown as what it says, edited only if you tap it.
 *
 * A boxed input per detail made the request screen LOOK like a form — six
 * empty-looking slots waiting to be filled — when nothing on it ever has to
 * be typed. What the picture said should read as a record. The box exists for
 * the rarer moment when the reader got something wrong.
 *
 * Still saved on blur, never on a button: a correction is finished when you
 * look away from it, the same gesture the builder uses.
 */

import { useEffect, useId, useRef, useState } from 'react'

export function Field({
  label,
  value,
  placeholder,
  type = 'text',
  shown = value,
  onSave,
}: {
  label: string
  value: string
  placeholder: string
  type?: 'text' | 'date'
  /** How it reads when nobody is changing it, where that differs. */
  shown?: string
  onSave: (next: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const [editing, setEditing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const name = useId()
  const said = useId()

  /*
   * THE DRAFT FOLLOWS THE RECORD WHEN THE RECORD CHANGES UNDER IT.
   *
   * Found by walking it: tapping a name in "Who is this from?" wrote the
   * buyer to the store and this field went on showing nothing, because its
   * `useState` had taken a copy at mount and never looked again. The record
   * was right and the screen was wrong, which is the worse of the two.
   *
   * NOT while it has focus: resyncing mid-edit would yank the text out from
   * under somebody's thumb the moment any other save landed.
   */
  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(value)
  }, [value])

  const commit = (): void => {
    setEditing(false)
    if (draft !== value) onSave(draft)
  }

  return (
    <div className="block">
      <span id={name} className="text-[11px] font-medium opacity-70">
        {label}
      </span>
      {editing ? (
        /*
          NAMED BY THE LABEL ABOVE, ONCE.

          `aria-labelledby` rather than `aria-label`, and rather than a
          wrapping `<label>`: the transcript caught this screen saying "Who
          asked, Who asked, textbox" back when it had both.
        */
        <input
          ref={input}
          type={type}
          value={draft}
          placeholder={placeholder}
          aria-labelledby={name}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
            if (event.key === 'Escape') {
              // Left as it was. A correction nobody meant to start should
              // cost nothing to abandon.
              setDraft(value)
              setEditing(false)
            }
          }}
          className="recessed mt-1 min-h-tap w-full rounded-lg px-3 text-sm"
        />
      ) : (
        <button
          type="button"
          // "Who asked, Okoro & Sons, button" — the detail and what it says,
          // in one breath, before the invitation to change it.
          aria-labelledby={`${name} ${said}`}
          onClick={() => {
            setDraft(value)
            setEditing(true)
          }}
          className="tap-scale -mx-1 mt-0.5 flex min-h-tap w-full items-center rounded-lg px-1 text-start text-sm"
        >
          {/*
            A HAIRLINE UNDER THE WORDS, and nothing more.

            Something has to say "this can be changed" — without it a person
            has no reason to think the screen answers to them at all — but a
            border all the way round is the box this screen just stopped
            drawing. The line sits under the value only, so a blank detail
            still shows where its answer would go.
          */}
          <span
            id={said}
            className={`border-b border-edge/20 pb-0.5 ${value === '' ? 'opacity-70' : ''}`}
          >
            {value === '' ? placeholder : shown}
          </span>
        </button>
      )}
    </div>
  )
}
