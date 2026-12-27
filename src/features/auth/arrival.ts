/**
 * What an emailed link, or a return from Google, left in the address (§R).
 *
 * Every one of these can fail, and used to fail without a word: the person saw
 * the sign-in screen again and nothing on it said why. So the address is read
 * here, once, and what came of it is said.
 *
 * `token_hash` works in any browser: a link is often opened in the mail app's
 * own. `code` works only in the browser that asked for it. Which one is sent is
 * decided by the email templates (`docs/deploy/sign-in.md`).
 */

/** What the link was for. We put it on the address ourselves (`redirect.ts`). */
export type LinkFor = 'confirm' | 'reset'

export type Arrival =
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly why: 'link_expired' | 'google_stopped' }
  | { readonly kind: 'token'; readonly token: string; readonly type: 'email' | 'recovery' }
  | { readonly kind: 'code'; readonly code: string; readonly link: LinkFor | null }

/** Ours to read, and ours to take off the address again afterwards. */
const OURS = ['code', 'token_hash', 'type', 'link', 'error', 'error_code', 'error_description', 'sb'] as const

export function readArrival(address: string): Arrival {
  const url = new URL(address)
  // Supabase puts a refusal after the "?", after the "#", or both.
  const hash = new URLSearchParams(url.hash.slice(1))
  const read = (name: string): string | null => url.searchParams.get(name) ?? hash.get(name)

  const link = read('link')
  const wanted: LinkFor | null = link === 'confirm' || link === 'reset' ? link : null
  if (read('error') !== null || read('error_code') !== null) {
    return { kind: 'refused', why: wanted !== null || read('error_code') === 'otp_expired' ? 'link_expired' : 'google_stopped' }
  }
  const token = read('token_hash')
  if (token !== null && token !== '') {
    return { kind: 'token', token, type: read('type') === 'recovery' ? 'recovery' : 'email' }
  }
  const code = url.searchParams.get('code')
  if (code !== null && code !== '') return { kind: 'code', code, link: wanted }
  return { kind: 'none' }
}

/** The same address without it: a one-time code has no business in the history, or in a reload. */
export function withoutArrival(address: string): string {
  const url = new URL(address)
  for (const name of OURS) url.searchParams.delete(name)
  return `${url.pathname}${url.search}`
}
