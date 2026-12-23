/**
 * NO PICTURE IS KEPT AS A BORROWED ADDRESS.
 *
 * `URL.createObjectURL` gives an address that dies with the page and with the
 * file behind it. Three places may make one, each for a moment: a picture shown
 * while its copy is being stored, a file being saved to the device, and the
 * engines' own code in the demo. Anywhere else is a picture that will break.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { expect, it } from 'vitest'

const ALLOWED = ['src/app/intake/live.ts', 'src/share/save.ts', 'src/web/engines.demo.ts']

it('makes an object URL only where it lasts a moment', () => {
  const makers = (readdirSync('src', { recursive: true }) as string[])
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => join('src', name))
    .filter((path) => /createObjectURL\(/.test(readFileSync(path, 'utf8')))
    .sort()
  expect(makers).toEqual(ALLOWED)
})
