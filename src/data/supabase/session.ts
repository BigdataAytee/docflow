/**
 * The session port, over Supabase (§R, §P).
 *
 * Thin on purpose: `auth.ts` already holds the auth rules and `account.ts`
 * holds the company bootstrap, including the refresh that a token minted
 * before the company cannot avoid needing. This joins them into the one
 * interface the app sees.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import type { LinkOutcome, NewBusiness, SessionService, SessionStage } from '../session'
import { type Arrival, readArrival, withoutArrival } from '../../features/auth/arrival'
import { classifyAuthFailure } from '../../features/auth/refusal'
import { inTime } from '../../web/inTime'
import { readEnabledProviders } from '../../features/auth/providers'
import { authRedirectTo } from '../../features/auth/redirect'
import { readConfig } from './client'
import { createAuthService } from './auth'
import { accountState, businessAsking, companyFromToken, createCompany, joinBusiness } from './account'
import { browserStorage, storedAccessToken, storedEmail } from './persisted'

/** That a reset link was followed and no password chosen yet: a reload must not lose it. */
const CHOOSING = 'docflow.newPassword'
const choosing = {
  is: (): boolean => {
    try {
      return globalThis.sessionStorage?.getItem(CHOOSING) === 'yes'
    } catch {
      return false
    }
  },
  start: (): void => {
    try {
      globalThis.sessionStorage?.setItem(CHOOSING, 'yes')
    } catch {
      // Then a reload goes to Home, signed in, and Settings can send another.
    }
  },
  end: (): void => {
    try {
      globalThis.sessionStorage?.removeItem(CHOOSING)
    } catch {
      // Nothing was kept.
    }
  },
}

export function createSupabaseSession(
  client: SupabaseClient,
  env: Record<string, string | undefined> = import.meta.env as unknown as Record<
    string,
    string | undefined
  >,
): SessionService {
  const auth = createAuthService(client)

  /*
   * Asked once and remembered. The answer changes when somebody edits the
   * project's dashboard, not while a person is looking at the sign-in screen,
   * and re-asking on every render would put a network round trip in front of
   * a button that is usually not even drawn.
   */
  let providers: Promise<ReadonlySet<string>> | null = null

  /* The site the person is on; the emailed link comes back to it. */
  const origin = (): string => globalThis.location?.origin ?? ''

  const listeners = new Set<() => void>()
  const changed = (): void => listeners.forEach((listener) => listener())

  /** Whatever a link brought is settled before anybody is asked who they are. */
  const follow = async (arrival: Arrival): Promise<LinkOutcome | undefined> => {
    if (arrival.kind === 'none') return undefined
    if (arrival.kind === 'refused') return arrival.why
    const { data, error } =
      arrival.kind === 'token'
        ? await client.auth.verifyOtp({ token_hash: arrival.token, type: arrival.type })
        : await client.auth.exchangeCodeForSession(arrival.code)
    if (error === null) {
      const reset = arrival.kind === 'token' ? arrival.type === 'recovery' : arrival.link === 'reset' || ('redirectType' in data && data.redirectType === 'recovery')
      if (reset) choosing.start()
      return undefined
    }
    if (classifyAuthFailure(error).kind === 'offline') return 'link_unchecked'
    if (arrival.kind === 'token') return 'link_expired'
    // A code cannot be used here. Supabase had already confirmed the address
    // before it sent them back with one.
    return arrival.link === 'confirm' ? 'confirmed' : arrival.link === 'reset' ? 'other_browser' : 'google_stopped'
  }
  const address = globalThis.location?.href
  const arrival: Arrival = address === undefined ? { kind: 'none' } : readArrival(address)
  let link: LinkOutcome | undefined
  const arrived: Promise<void> =
    arrival.kind === 'none'
      ? Promise.resolve()
      : inTime(follow(arrival), 30_000)
          .catch((): LinkOutcome => 'link_unchecked')
          .then((outcome) => {
            link = outcome
            // Left on the address when nobody answered, so a reload tries again.
            if (outcome !== 'link_unchecked') globalThis.history.replaceState(null, '', withoutArrival(globalThis.location.href))
          })

  /** The company claim from the session supabase-js persisted, if any. */
  const companyFromStorage = (): string | null => {
    const token = storedAccessToken(browserStorage, 'docflow.auth')
    return token === null ? null : companyFromToken(token)
  }

  return {
    /*
     * The page opens on it at once and `current` is asked behind it: over a
     * poor connection an old token is seconds of waiting to be renewed. It
     * authorises nothing; the server judges every request by itself.
     */
    remembered() {
      const companyId = arrival.kind === 'none' && !choosing.is() ? companyFromStorage() : null
      const email = storedEmail(browserStorage, 'docflow.auth')
      return companyId === null ? null : { kind: 'ready', companyId, ...(email === null ? {} : { email }) }
    },

    async current(): Promise<SessionStage> {
      await arrived
      const state = await auth.currentState()
      if (state.kind === 'signed_out') return { kind: 'signed_out', ...(link === undefined ? {} : { link }) }
      if (state.kind === 'authenticated' && choosing.is()) {
        const address = state.user.email
        return { kind: 'new_password', ...(address === undefined ? {} : { email: address }) }
      }

      /*
       * THE COMPANY COMES FROM THE TOKEN WE ALREADY HAVE, never from a second
       * lookup — and that is a fix, not a tidy-up.
       *
       * `accountState` asks `getSession()` again. Offline, after a refresh it
       * could not complete, that second ask answers null and the stage came
       * back `needs_company` — so a person with weeks of work on the device
       * reopened the app and was shown the BUSINESS SETUP screen. Not a login
       * screen, but every bit as wrong: the requirement is Home, every time.
       *
       * A stale session still opens the app (§M — expired credentials pause
       * sync, they never lock anybody out), so the claim is read from the
       * token in hand, and from the persisted one when there is no live
       * session to read. An expired token still says which business the
       * records belong to, and that fact does not expire with it. Nothing is
       * authorised on the strength of it: the server re-checks every claim on
       * every request, which is what RLS is for.
       */
      const companyId =
        state.kind === 'authenticated'
          ? companyFromToken(state.session.access_token)
          : companyFromStorage()
      if (companyId === null) {
        // No claim anywhere: a genuinely fresh sign-up that has not made a
        // business yet, which is the one case that screen is for.
        const account = await accountState(client)
        if (account.kind !== 'ready') return { kind: 'needs_company' }
        return { kind: 'ready', companyId: account.companyId }
      }

      // From the session, never from a row: this is the address that signs
      // in, and a copy kept elsewhere is the one that goes stale.
      const email = state.kind === 'authenticated' ? state.user.email : undefined
      return {
        kind: 'ready',
        companyId,
        ...(email === undefined || email === '' ? {} : { email }),
      }
    },

    onChange(listener) {
      listeners.add(listener)
      const stop = auth.onChange(() => listener())
      return () => {
        listeners.delete(listener)
        stop()
      }
    },

    async signIn(email, password) {
      await auth.signInWithPassword(email, password)
    },
    async signUp(email, password) {
      const state = await auth.signUpWithPassword(email, password, authRedirectTo(origin(), 'confirm'))
      // No session back from a sign-up means the project wants the address
      // confirmed first. That is a state to SAY, not one to sit silently in.
      return { needsEmailConfirmation: state.kind === 'signed_out' }
    },

    signInWithGoogle: (redirectTo) => auth.signInWithGoogle(redirectTo),

    enabledProviders() {
      const { url, anonKey } = readConfig(env)
      providers ??= readEnabledProviders(url, anonKey)
      return providers
    },
    sendPasswordReset: (email) => auth.sendPasswordReset(email, authRedirectTo(origin(), 'reset')),
    resendConfirmation: (email) => auth.resendConfirmation(email, authRedirectTo(origin(), 'confirm')),
    async setPassword(password) {
      await auth.setPassword(password)
      choosing.end()
      changed()
    },
    async signOut() {
      choosing.end()
      link = undefined
      await auth.signOut()
      changed()
    },

    asking: () => businessAsking(client),
    join: (companyId) => joinBusiness(client, companyId),

    async createCompany(input: NewBusiness) {
      try {
        const { companyId } = await createCompany(client, input)
        return { companyId }
      } catch (cause) {
        // It may have been made and only the answer lost, and then every try
        // after is refused for having one already. The token knows.
        const { data } = await client.auth.refreshSession()
        const companyId = data.session === null ? null : companyFromToken(data.session.access_token)
        if (companyId !== null) return { companyId }
        throw cause
      }
    },
  }
}
