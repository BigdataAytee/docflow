/** Emailed links come back to the site the person is on, and are read there. */
import { expect, it } from 'vitest'

import { readArrival, withoutArrival } from './arrival'
import { authRedirectTo } from './redirect'

const SITE = 'https://docflow.example.workers.dev'

it('comes back to the site the person is on, saying what it was for', () => {
  expect(authRedirectTo(SITE, 'reset')).toBe(`${SITE}/?link=reset`)
  expect(readArrival(`${authRedirectTo(SITE, 'confirm')}&code=abc`)).toEqual({ kind: 'code', code: 'abc', link: 'confirm' })
})

it.each([
  ['/', { kind: 'none' }],
  ['/customers?q=ada#top', { kind: 'none' }],
  ['/?code=abc', { kind: 'code', code: 'abc', link: null }],
  ['/?token_hash=h&type=recovery', { kind: 'token', token: 'h', type: 'recovery' }],
  ['/?token_hash=h&type=email', { kind: 'token', token: 'h', type: 'email' }],
  // Supabase says it twice, or only after the "#".
  ['/?link=reset&error=access_denied&error_code=otp_expired#error=access_denied&error_code=otp_expired', { kind: 'refused', why: 'link_expired' }],
  ['/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid', { kind: 'refused', why: 'link_expired' }],
  ['/?error=access_denied&error_description=The+user+denied', { kind: 'refused', why: 'google_stopped' }],
])('reads %s', (path, arrival) => {
  expect(readArrival(SITE + path)).toEqual(arrival)
})

it('is taken off the address, and nothing else is', () => {
  expect(withoutArrival(`${SITE}/customers?q=ada&code=abc&link=confirm#error=x`)).toBe('/customers?q=ada')
})
