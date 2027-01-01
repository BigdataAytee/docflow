/**
 * The session port (§C, §R).
 *
 * What the app needs to know about "who is using this, and which company are
 * they" — expressed with no client in sight, exactly like
 * `src/data/repositories`. `AccountGate` talks to this and nothing else, so
 * the gate has no opinion about Supabase and would work unchanged over the
 * SQLite-plus-sync backend Phase 4 brings.
 *
 * The three stages are the three things that can be true, and they have to be
 * settled in order: a token with no company is denied every row by RLS (§P),
 * so "signed in" is not the same question as "has a company".
 */

/** What came of a link somebody opened, when it did not simply sign them in. */
export type LinkOutcome =
  | 'link_expired'
  /** Confirmed, but opened in a browser that cannot be signed in by it. */
  | 'confirmed'
  /** A reset link opened in a browser that did not ask for it. */
  | 'other_browser'
  | 'google_stopped'
  /** Nobody answered. The link is still good. */
  | 'link_unchecked'

export type SessionStage =
  | { readonly kind: 'signed_out'; readonly link?: LinkOutcome }
  /** They followed a reset link: signed in, and here to choose a new password. */
  | { readonly kind: 'new_password'; readonly email?: string }
  /** Signed in, but no company yet — a fresh sign-up (§R). */
  | { readonly kind: 'needs_company' }
  | {
      readonly kind: 'ready'
      readonly companyId: string
      /**
       * The signed-in address, when there is an account behind this build.
       *
       * Settings → Your account shows it and sends the password reset to it,
       * and both need it to come from the SESSION rather than from a record:
       * the email that signs in is the auth provider's, and a copy kept
       * anywhere else would be the one that goes stale.
       *
       * Absent on the demo backend, which has no account at all.
       */
      readonly email?: string
    }

export interface NewBusiness {
  readonly name: string
  readonly localeRegion: string
  readonly currency: string
}

export interface SessionService {
  /** Who this browser was left signed in as, before anybody has been asked. */
  remembered?(): SessionStage | null
  current(): Promise<SessionStage>
  /** Sign-in, sign-out and token refresh all arrive here. */
  onChange(listener: () => void): () => void
  signIn(email: string, password: string): Promise<void>
  /**
   * Creates the account, and says whether it is usable YET.
   *
   * Returning this rather than void is what lets the screen say "check your
   * email". A project with confirmations on creates no session here, so the
   * sign-in screen simply stayed as it was and nothing on it had changed —
   * which reads exactly like a button that did nothing.
   */
  signUp(email: string, password: string): Promise<{ needsEmailConfirmation: boolean }>
  /** Returns the provider URL to send the browser to. */
  signInWithGoogle(redirectTo: string): Promise<{ url: string }>
  /**
   * Which external providers this project actually has configured.
   *
   * A sign-in screen asks before drawing a provider button, because §N does
   * not allow offering a control whose only outcome is an error — which is
   * what "Continue with Google" was on a project with no Google credentials.
   * Unknown reads as none; see `features/auth/providers`.
   */
  enabledProviders(): Promise<ReadonlySet<string>>
  /** The link comes back to this site. */
  sendPasswordReset(email: string): Promise<void>
  /** The confirmation email again: it gets lost, and it expires. */
  resendConfirmation(email: string): Promise<void>
  /** After a reset link. The stage moves on once it is saved. */
  setPassword(password: string): Promise<void>
  /** Always ends the session on this device, whether or not the server could be told. */
  signOut(): Promise<void>
  /**
   * Create the first company and come back with a session that KNOWS about
   * it. Returning the id is deliberate: a caller that had to re-read it might
   * do so with a token minted before the company existed, which is the whole
   * trap this flow exists to avoid.
   */
  createCompany(input: NewBusiness): Promise<{ companyId: string }>
  /** The business whose owner has asked this person in, if one has. */
  asking?(): Promise<{ readonly id: string; readonly name: string } | null>
  /** Into it, with a session that knows it. */
  join?(companyId: string): Promise<void>
}
