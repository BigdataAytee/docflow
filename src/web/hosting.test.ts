/** What Cloudflare is told. Its own runtime was tried by hand; this keeps what made it work. */
import { readFileSync } from 'node:fs'

import ts from 'typescript'
import { expect, it } from 'vitest'

it('answers every address with the app, and lets a branch be previewed', () => {
  const { config } = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync('wrangler.jsonc', 'utf8')) as { config: Record<string, unknown> }
  expect(config).toMatchObject({
    name: 'docflow',
    main: 'worker/index.ts',
    assets: { directory: './dist', not_found_handling: 'single-page-application', run_worker_first: ['/api/*'] },
    // Cloudflare's own models. A preview takes nothing from what is above it, so it is all said twice.
    ai: { binding: 'AI' },
    durable_objects: { bindings: [{ name: 'COUNT', class_name: 'Count' }] },
    previews: { ai: { binding: 'AI' }, durable_objects: { bindings: [{ name: 'COUNT', class_name: 'Count' }] } },
  })
})
