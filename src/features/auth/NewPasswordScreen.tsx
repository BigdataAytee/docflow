/**
 * Choosing a new password (§R): where a reset link leads.
 *
 * The link proves who they are and signs them in. Until this screen existed
 * that was all it did, so somebody who had forgotten their password was let in
 * once and had still forgotten it.
 */
import { useId, useState } from 'react'

import { type UiStrings, format } from '../../domain/locale/data/strings'
import { inTime } from '../../web/inTime'
import { PASSWORD_MIN_LENGTH, passwordProblem } from './password'
import { classifyAuthFailure, refusalMessage } from './refusal'

export interface NewPasswordScreenProps {
  readonly strings: UiStrings
  readonly email?: string
  readonly onSave: (password: string) => Promise<void>
  /** The way out for somebody who opened the link by mistake. */
  readonly onSignOut: () => Promise<void>
}

export function NewPasswordScreen({ strings, email, onSave, onSignOut }: NewPasswordScreenProps) {
  const a = strings.account
  const id = useId()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tooShort = password !== '' && passwordProblem(password) !== null
  const canSave = password !== '' && !tooShort && !busy

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <h1 className="text-xl font-bold">{a.newPasswordTitle}</h1>
      <p className="mt-2 text-sm opacity-70">{email === undefined ? a.newPasswordBody : format(a.newPasswordFor, { email })}</p>
      <form
        className="mt-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (!canSave) return
          setBusy(true)
          setError(null)
          inTime(onSave(password), 30_000)
            .catch((cause: unknown) => setError(refusalMessage(classifyAuthFailure(cause), strings)))
            .finally(() => setBusy(false))
        }}
      >
        {/* So a password manager files the new one under the right account. */}
        <input type="hidden" name="username" autoComplete="username" value={email ?? ''} readOnly />
        <label className="block text-xs font-medium opacity-70" htmlFor={id}>
          {a.newPassword}
        </label>
        <input
          id={id}
          type="password"
          autoComplete="new-password"
          autoFocus
          className="mt-1 min-h-tap w-full rounded-xl border border-edge/10 bg-surface px-3 text-sm"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={tooShort}
          aria-describedby={`${id}-rule`}
        />
        <p id={`${id}-rule`} className={`mt-1 text-xs ${tooShort ? 'text-status-warn' : 'opacity-70'}`}>
          {format(a.passwordRule, { count: PASSWORD_MIN_LENGTH })}
        </p>
        <button
          type="submit"
          disabled={!canSave}
          aria-busy={busy}
          className="raised tap-scale mt-5 min-h-tap w-full rounded-xl bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white disabled:opacity-70"
        >
          {busy ? a.savingPassword : a.savePassword}
        </button>
      </form>
      <button type="button" className="mt-4 min-h-tap text-xs font-medium underline opacity-70" onClick={() => void onSignOut()}>
        {a.signOut}
      </button>
      {error !== null && (
        <p className="mt-3 rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn" role="alert">
          {error}
        </p>
      )}
    </main>
  )
}
