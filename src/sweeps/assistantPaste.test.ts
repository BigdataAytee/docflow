/**
 * @vitest-environment node
 *
 * The file the owner pastes into Supabase is the assistant as it is now.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { expect, it } from 'vitest'

it('is what supabase/functions/assistant makes today (node tools/assistant-paste.mjs)', () => {
  const now = execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    "import { assistantPaste } from './tools/assistant-paste.mjs'; process.stdout.write(await assistantPaste())",
  ]).toString()
  expect(now).toContain('ANTHROPIC_API_KEY')
  expect(readFileSync('docs/deploy/assistant-function.txt', 'utf8')).toBe(now)
})
