/**
 * ONE FIELD OF AN ENQUIRY, saved when it loses focus.
 *
 * Its own file because every detail on the request screen is one of these and
 * nothing else is: what the reader read is a draft, and a person correcting it
 * should never have to find a save button. The same gesture the builder uses.
 */

import { useEffect, useRef, useState } from 'react'

export function Field({
  label,
  value,
  placeholder,
  type = 'text',
  onSave,
}: {
  label: string
  value: string
  placeholder: string
  type?: 'text' | 'date'
  onSave: (next: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const input = useRef<HTMLInputElement>(null)

  /*
   * THE DRAFT FOLLOWS THE RECORD WHEN THE RECORD CHANGES UNDER IT.
   *
   * Found by walking it: tapping a name in "Who is this from?" wrote the
   * buyer to the store and this field went on showing nothing, because its
   * `useState` had taken a copy at mount and never looked again. The record
   * was right and the screen was wrong, which is the worst of the two.
   *
   * NOT while it has focus: resyncing mid-edit would yank the text out from
   * under somebody's thumb the moment any other save landed.
   */
  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(value)
  }, [value])

  return (
    <label className="block">
      <span className="text-[11px] font-medium opacity-70">{label}</span>
      {/*
        NO `aria-label` HERE.
        
        The wrapping `<label>` already names the field; adding the same words
        again names it TWICE, and the transcript showed it — "Who asked, Who
        asked, textbox". The same mistake `CustomerList` records, made again
        in a file written three months later.
      */}
      <input
        ref={input}
        type={type}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== value) onSave(draft)
        }}
        className="recessed mt-1 min-h-tap w-full rounded-lg px-3 text-sm"
      />
    </label>
  )
}
