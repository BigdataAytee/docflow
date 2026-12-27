/** What the emailed links do, against a client that answers as told (§R). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createSupabaseSession } from './session'

const token = `x.${btoa(JSON.stringify({ app_metadata: { company_id: '11111111-1111-1111-1111-111111111111' } }))}.x`
const held = { access_token: token, refresh_token: 'r', user: { id: 'u', email: 'ada@example.test' } }
const REFUSED = { data: { session: null }, error: { status: 403, code: 'otp_expired', message: 'expired' } }

function open(path: string, auth: Record<string, unknown> = {}, signedIn = false) {
  history.replaceState(null, '', path)
  let session: typeof held | null = signedIn ? held : null
  const arrives = async () => ((session = held), { data: { session: held, redirectType: null }, error: null })
  const calls = {
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    refreshSession: vi.fn(async () => ({ data: { session: null }, error: { status: 400 } })),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    verifyOtp: vi.fn(arrives),
    exchangeCodeForSession: vi.fn(arrives),
    updateUser: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ((session = null), { error: null })),
    resetPasswordForEmail: vi.fn(async () => ({ error: null })),
    ...auth,
  }
  return { calls, service: createSupabaseSession({ auth: calls } as never, {}) }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => history.replaceState(null, '', '/'))

describe('a reset link', () => {
  it.each(['/?token_hash=h&type=recovery', '/?link=reset&code=c'])('asks for a new password, once, and through a reload: %s', async (path) => {
    const { service } = open(path)
    expect(await service.current()).toEqual({ kind: 'new_password', email: 'ada@example.test' })
    expect(location.search).toBe('')
    const reloaded = open('/', {}, true)
    expect((await reloaded.service.current()).kind).toBe('new_password')
    const moved = vi.fn()
    reloaded.service.onChange(moved)
    await reloaded.service.setPassword('hunter2hunter2')
    expect(moved).toHaveBeenCalled()
    expect((await reloaded.service.current()).kind).toBe('ready')
  })

  it('is not over until the password is saved', async () => {
    const { service } = open('/?token_hash=h&type=recovery', { updateUser: async () => ({ error: { code: 'weak_password', message: 'x' } }) })
    await service.current()
    await expect(service.setPassword('password')).rejects.toMatchObject({ code: 'weak_password' })
    expect((await service.current()).kind).toBe('new_password')
  })
})

describe('a link that does not sign anybody in says why', () => {
  const NO_VERIFIER = { data: {}, error: { status: 400, code: 'pkce_code_verifier_not_found', message: 'not found in storage' } }
  it.each([
    ['/?token_hash=h&type=email', { verifyOtp: async () => REFUSED }, 'link_expired'],
    ['/#error=access_denied&error_code=otp_expired', {}, 'link_expired'],
    ['/?link=confirm&code=c', { exchangeCodeForSession: async () => NO_VERIFIER }, 'confirmed'],
    ['/?link=reset&code=c', { exchangeCodeForSession: async () => NO_VERIFIER }, 'other_browser'],
  ] as const)('%s', async (path, auth, link) => {
    const { service } = open(path, auth)
    expect(await service.current()).toEqual({ kind: 'signed_out', link })
    expect(location.search + location.hash).toBe('')
  })

  it('keeps a link nobody answered, for a reload to try again', async () => {
    const { service } = open('/?token_hash=h&type=email', { verifyOtp: async () => ({ data: {}, error: { status: 0, message: 'Failed to fetch' } }) })
    expect(await service.current()).toEqual({ kind: 'signed_out', link: 'link_unchecked' })
    expect(location.search).toContain('token_hash=h')
  })
})

it('signs in from a confirmation link', async () => {
  const { service, calls } = open('/?token_hash=h&type=email')
  expect((await service.current()).kind).toBe('ready')
  await service.current()
  expect(calls.verifyOtp).toHaveBeenCalledOnce()
})

it('signs out with no connection', async () => {
  localStorage.setItem('docflow.auth', JSON.stringify(held))
  const { service } = open('/', { signOut: async () => ({ error: { status: 0, message: 'Failed to fetch' } }) }, true)
  const moved = vi.fn()
  service.onChange(moved)
  await service.signOut()
  expect(localStorage.getItem('docflow.auth')).toBeNull()
  expect(moved).toHaveBeenCalled()
})

it('sends links back to this site', async () => {
  const { service, calls } = open('/')
  await service.sendPasswordReset('ada@example.test')
  expect(calls.resetPasswordForEmail).toHaveBeenCalledWith('ada@example.test', { redirectTo: `${location.origin}/?link=reset` })
})
