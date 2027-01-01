/**
 * From "the app started" to "this company's records" (§R, §P).
 *
 * Three states, in order, and each one has to be settled before the next can
 * be asked:
 *
 *  1. **Signed out** → the sign-in screen. §R: initial auth needs a
 *     connection, and no demo is offered as a way past it.
 *  2. **Signed in, no company** → name the business. A token with no
 *     `company_id` is denied every row by RLS (§P), so mounting the app here
 *     would render an empty account on every screen with nothing to explain
 *     it. That is the failure this gate exists to make impossible.
 *  3. **Signed in, with a company** → the app, on that company.
 *
 * The company comes from the TOKEN rather than from a table, because the token
 * is what every policy is judged against. Asking anything else risks the app
 * and the database disagreeing about which company a session is — and the app
 * losing, silently, on every read.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import type { SessionService, SessionStage } from '../data/session'
import { SessionActionsProvider } from './session-context'
import { NewPasswordScreen } from '../features/auth/NewPasswordScreen'
import { SignInScreen } from '../features/auth/SignInScreen'
import { NewBusinessScreen, regionFromBrowser } from '../features/auth/NewBusinessScreen'
import { stringsFor } from '../domain/locale/data/strings'
import { EmptyState, SkeletonList } from '../ui'
import { inTime } from '../web/inTime'

/** Longer than the wait for a link to be checked, which comes first. */
const PATIENCE_MS = 45_000

type Stage = { readonly kind: 'resolving' } | { readonly kind: 'not_reached' } | SessionStage

export interface AccountGateProps {
  readonly session: SessionService
  readonly children: (companyId: string) => ReactNode
}

export function AccountGate({ session, children }: AccountGateProps) {
  const [stage, setStage] = useState<Stage>(() => session.remembered?.() ?? { kind: 'resolving' })

  /*
   * What the project has enabled, or `null` while nobody has answered.
   *
   * Null and "none" are deliberately the same to the button below: an
   * unanswered probe must not draw a provider. It never throws — see
   * `auth/providers` — so there is no error branch to render.
   */
  const [providers, setProviders] = useState<ReadonlySet<string> | null>(null)

  // Before a company is known there is no company language to read, so the
  // account screens use the catalogue default. This is the one place in the
  // app where that is correct rather than a shortcut: §D resolves language
  // from the company, and there is not one yet.
  const strings = stringsFor('en')

  /* The newest question's answer is the one shown, whichever comes back last. */
  const asked = useRef(0)
  const resolve = useCallback(async () => {
    const mine = (asked.current += 1)
    let next: Stage
    try {
      next = await inTime(session.current(), PATIENCE_MS)
    } catch (cause) {
      console.warn('The session could not be read:', cause)
      next = { kind: 'not_reached' }
    }
    if (mine !== asked.current) return
    // Somebody already working is not put out because a later question failed.
    setStage((now) => (next.kind === 'not_reached' && now.kind === 'ready' ? now : next))
  }, [session])

  useEffect(() => {
    let mounted = true
    const settle = () => {
      if (mounted) void resolve()
    }
    settle()
    // Asked alongside the session rather than from the sign-in screen: the
    // screen takes its callbacks, and a component that fetches to decide
    // whether it may render a button cannot be tested without a network.
    void session.enabledProviders().then((enabled) => {
      if (mounted) setProviders(enabled)
    })
    // Sign-in, sign-out and token refresh all arrive here, so the gate follows
    // the session rather than sampling it once at mount.
    const stop = session.onChange(settle)
    return () => {
      mounted = false
      stop()
    }
  }, [session, resolve])

  if (stage.kind === 'resolving') {
    // A skeleton, never a spinner (CLAUDE.md).
    return (
      <main className="mx-auto w-full max-w-md px-5 py-10">
        <SkeletonList rows={3} />
      </main>
    )
  }

  if (stage.kind === 'not_reached') {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-10">
        <EmptyState
          title={strings.account.notReached}
          body={strings.account.notReachedBody}
          action={
            <button
              type="button"
              onClick={() => {
                setStage({ kind: 'resolving' })
                void resolve()
              }}
              className="min-h-tap rounded-full bg-brand px-5 text-sm font-semibold text-white"
            >
              {strings.common.retry}
            </button>
          }
        />
      </main>
    )
  }

  if (stage.kind === 'new_password') {
    return (
      <NewPasswordScreen
        strings={strings}
        {...(stage.email === undefined ? {} : { email: stage.email })}
        onSave={(password) => session.setPassword(password)}
        onSignOut={() => session.signOut()}
      />
    )
  }

  if (stage.kind === 'signed_out') {
    return (
      <SignInScreen
        strings={strings}
        {...(stage.link === undefined ? {} : { link: stage.link })}
        onResend={(email) => session.resendConfirmation(email)}
        onSignIn={(email, password) => session.signIn(email, password)}
        onSignUp={(email, password) => session.signUp(email, password)}
        /*
         * Only when the project actually has Google configured. Rendering it
         * unconditionally meant that on a project without credentials the
         * button's only possible outcome was GoTrue's "Unsupported provider",
         * which §N does not allow a control to be. `undefined` hides it, and
         * an unread answer is `undefined` too — see `auth/providers`.
         */
        {...(providers?.has('google') === true
          ? {
              onGoogle: async () => {
                const { url } = await session.signInWithGoogle(window.location.origin)
                window.location.assign(url)
              },
            }
          : {})}
        onReset={(email) => session.sendPasswordReset(email)}
      />
    )
  }

  if (stage.kind === 'needs_company') {
    const suggested = regionFromBrowser()
    return (
      <NewBusinessScreen
        strings={strings}
        {...(suggested === undefined ? {} : { suggestedRegion: suggested })}
        onCreate={async ({ name, region, currency }) => {
          // The id comes back from a session that has already been refreshed,
          // so it names a company this token can actually read. Trusting the
          // call rather than re-reading is the point (see `account.ts`).
          const { companyId } = await session.createCompany({
            name,
            localeRegion: region,
            currency,
          })
          setStage({ kind: 'ready', companyId })
        }}
        {...(session.asking === undefined || session.join === undefined
          ? {}
          : {
              asking: () => session.asking?.() ?? Promise.resolve(null),
              onJoin: async (companyId: string) => {
                await session.join?.(companyId)
                setStage({ kind: 'ready', companyId })
              },
            })}
        onSignOut={() => session.signOut()}
      />
    )
  }

  /*
   * The session reaches the app from here and nowhere else. `Home` has
   * accepted an `onLogOut` prop since it was written and nothing could supply
   * one, because this component hands its children a company id and stops —
   * so the installed app had no way to sign out at all.
   */
  return (
    <SessionActionsProvider
      {...(stage.email === undefined ? {} : { email: stage.email })}
      signOut={() => session.signOut()}
      sendPasswordReset={async () => {
        // The address comes from the SESSION, so a reset can only ever be
        // sent to the account that asked for it — never to something typed
        // into a box on a screen somebody else might be holding (§P).
        if (stage.email === undefined) return
        await session.sendPasswordReset(stage.email)
      }}
    >
      {children(stage.companyId)}
    </SessionActionsProvider>
  )
}
