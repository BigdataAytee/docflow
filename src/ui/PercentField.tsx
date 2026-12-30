/**
 * A rate, as somebody types it. What was typed is kept as typed: a box that
 * showed the number back lost the dot of `7.` before the 5 could follow it,
 * and nobody could charge 7.5% (owner, 30 Dec 2026).
 */
import { useState } from 'react'

export const percentIn = (typed: string): number => {
  const value = Number(typed.trim().replace(',', '.'))
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 0
}

export function PercentField({ value, onValue, label, className }: { readonly value: number; readonly onValue: (value: number) => void; readonly label: string; readonly className: string }) {
  const [typed, setTyped] = useState(String(value))
  // Changed by something else: the order it is for, or Settings.
  const shown = percentIn(typed) === value ? typed : String(value)
  return (
    <input
      inputMode="decimal"
      autoComplete="off"
      value={shown}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const next = event.target.value.replace(/[^\d.,]/g, '')
        setTyped(next)
        onValue(percentIn(next))
      }}
      aria-label={label}
      className={className}
    />
  )
}
