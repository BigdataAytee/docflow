/**
 * The confirmation link that opened a dev server (§R, §C).
 *
 * A new owner confirmed their email and landed on `localhost:3000`. Two halves
 * have to hold: the link is sent back to the site they are on, and the client
 * reads the code off it when it arrives.
 */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

import { authRedirectTo } from './redirect'

it('comes back to the site the person is on', () => {
  expect(authRedirectTo('https://app.example.com')).toBe('https://app.example.com')
})

it('is read by the client when it lands', () => {
  expect(readFileSync('src/data/supabase/client.ts', 'utf8')).toMatch(/detectSessionInUrl: true/)
})
