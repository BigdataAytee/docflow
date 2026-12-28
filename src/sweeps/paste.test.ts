/** The file the owner pastes into Supabase holds the migrations, word for word. */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, it } from 'vitest'

const FROM = join(process.cwd(), 'supabase/migrations')
const pasted = readFileSync(join(process.cwd(), 'docs/deploy/database-to-0043.sql'), 'utf8')

it('is every change from 0022 to 0043 but the one that takes away, in order, and says so to Supabase', () => {
  const names = readdirSync(FROM).filter((name) => name >= '0022' && name < '0044' && !name.startsWith('0026')).sort()
  expect(names).toHaveLength(21)
  let at = 0
  for (const name of names) {
    const found = pasted.indexOf(readFileSync(join(FROM, name), 'utf8').trimEnd(), at)
    expect(found, name).toBeGreaterThan(at)
    at = found
    expect(pasted).toContain(`('${name.slice(0, 4)}', '${name.slice(5, -4)}')`)
  }
})

it('gives the letterhead with the same change the migrations hold', () => {
  const file = readFileSync(join(process.cwd(), 'docs/deploy/sikky-letterhead.sql'), 'utf8')
  expect(file).toContain(readFileSync(join(FROM, '0044_letterhead.sql'), 'utf8').trimEnd())
})
