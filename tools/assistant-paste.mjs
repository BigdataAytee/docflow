/**
 * The assistant's server half as one file, for pasting into Supabase's editor.
 * After changing supabase/functions/assistant:  node tools/assistant-paste.mjs
 */
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import { build } from 'esbuild'

export const PASTED = 'docs/deploy/assistant-function.txt'

export async function assistantPaste() {
  const made = await build({
    entryPoints: ['supabase/functions/assistant/index.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'esnext',
    charset: 'utf8',
    external: ['https://*', 'npm:*'],
    logLevel: 'error',
  })
  return made.outputFiles[0].text
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) writeFileSync(PASTED, await assistantPaste())
