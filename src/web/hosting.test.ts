/** What Cloudflare is told. Its own runtime was tried by hand; this keeps what made it work. */
import { readFileSync } from 'node:fs'

import ts from 'typescript'
import { expect, it } from 'vitest'

it('answers every address with the app, and lets a branch be previewed', () => {
  const { config } = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync('wrangler.jsonc', 'utf8')) as { config: Record<string, unknown> }
  expect(config).toMatchObject({
    name: 'docflow',
    assets: { directory: './dist', not_found_handling: 'single-page-application' },
    previews: {},
  })
})
