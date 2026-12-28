import { readFileSync, readdirSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { serverKey } from '../../supabase/functions/_shared/serverKey'

describe('the key the server half uses', () => {
  it('is the new one where there is one, and the old one otherwise', () => {
    expect(serverKey('{"default":"new"}', 'old')).toBe('new')
    expect(serverKey('{"default":"new"}', undefined)).toBe('new')
    for (const named of [undefined, '', '{}', 'null', '{"default":""}', 'not json']) expect(serverKey(named, 'old')).toBe('old')
    expect(serverKey(undefined, undefined)).toBe('')
  })

  it('is asked for that way by every function', () => {
    const names = readdirSync('supabase/functions').filter((name) => name !== '_shared')
    expect(names.length).toBeGreaterThan(1)
    for (const name of names) {
      expect(readFileSync(`supabase/functions/${name}/index.ts`, 'utf8'), name).toContain(
        "serverKey(Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))",
      )
    }
  })
})
