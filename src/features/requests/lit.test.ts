/**
 * The box round a found word has to let the word be read.
 *
 * It first shipped to a screenshot as a solid black bar OVER the part number:
 * `fill-warn` is not a colour this app has, Tailwind says nothing about a class
 * it does not know, and an SVG shape with no fill is black. No DOM test can see
 * that, so this compiles the viewer's own classes and looks at what came out.
 */
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import tailwind from 'tailwindcss'
import { expect, it } from 'vitest'

it('draws the box in real colours, and see-through', async () => {
  const raw = readFileSync('src/features/requests/PageViewer.tsx', 'utf8')
  const classes = [...raw.matchAll(/(?:^|["\s])((?:fill|stroke)-[\w/-]+)/gm)].map((m) => m[1] ?? '')
  expect(classes.length).toBeGreaterThanOrEqual(2)

  // By a variable: the config is plain JS and has no types to import.
  const path = '../../../tailwind.config.js'
  const config = ((await import(/* @vite-ignore */ path)) as { default: object }).default
  const { css } = await postcss([
    tailwind({ ...config, content: [{ raw, extension: 'tsx' }] } as never),
  ]).process('@tailwind utilities;', { from: undefined })
  for (const name of classes) expect(css, name).toContain(`.${name.replace('/', '\\/')}`)
  expect(classes.filter((name) => name.startsWith('fill-')).every((name) => /\/[1-4]\d$/.test(name))).toBe(true)
})
