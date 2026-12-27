/** Words the owner has said the app does not use, in any language it speaks. */
import { expect, it } from 'vitest'

import { stringsFor } from '../domain/locale/data/strings'

const all = (value: unknown): string[] => (typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(all) : [])

it('never says Rev', () => {
  const said = all(stringsFor('en'))
  expect(said.length).toBeGreaterThan(500)
  expect(said.filter((words) => /\brev\b|\brevision\b/i.test(words))).toEqual([])
})
