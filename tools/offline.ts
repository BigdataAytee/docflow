/** Writes `sw.js` beside the build it keeps, listing exactly that build. */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Plugin, Rollup } from 'vite'

import { ENGINE_PATHS } from '../src/web/engine-paths'

/** Cloudflare Pages refuses a file over this, and with it the whole deploy. */
export const HOST_FILE_LIMIT = 25 * 1024 * 1024

const root = (...parts: string[]): string => join(process.cwd(), ...parts)

/**
 * Built, and not wanted by everybody who opens the app: what opens a PDF or makes one small, the
 * parts of the database this app does not use, and whichever of the account's
 * client and the device's database this build has no use for. They are fetched
 * when something asks for them, and kept from then on.
 */
const unwanted = (account: boolean, file: Rollup.OutputAsset | Rollup.OutputChunk): boolean => {
  const has = (part: string): boolean => file.type === 'chunk' && file.moduleIds.some((id) => id.includes(part))
  if (has('/pdfjs-dist/') || /\/small\.worker-/.test(file.fileName) || /\/sqlite3-(worker1|opfs-async-proxy)-/.test(file.fileName)) return true
  return account
    ? has('/src/data/sqlite/') || /\/(sqlite3|store\.worker)-/.test(file.fileName)
    : has('/@supabase/') || has('/src/data/supabase/')
}

export const offline = (): Plugin => {
  let account = false
  return {
    name: 'docflow-offline',
    apply: 'build',
    configResolved({ env }) {
      account = ((env['VITE_SUPABASE_URL'] as string | undefined) ?? '') !== ''
    },
    generateBundle: {
      // Last, so what the other plugins add is here to be counted.
      order: 'post',
      handler(_options, bundle) {
        const served = Object.values(bundle).map((file) => ({
          path: `/${file.fileName}`,
          later: unwanted(account, file),
          body: file.type === 'chunk' ? file.code : file.source,
        }))
        for (const { path, body } of served) {
          if (Buffer.byteLength(body) > HOST_FILE_LIMIT) this.error(`${path} is over the host's 25 MB limit`)
        }
        const publicFiles = readdirSync(root('public')).map((name) => ({
          path: `/${name}`,
          later: false,
          body: readFileSync(root('public', name)),
        }))
        const kept = [...served, ...publicFiles].filter(
          ({ path, later }) =>
            !later &&
            path !== '/_headers' &&
            path !== '/account.json' &&
            !path.endsWith('.map') &&
            !ENGINE_PATHS.some((engine) => path.startsWith(engine)),
        )
        const worker = readFileSync(root('tools/offline/sw.js'), 'utf8')
        const version = createHash('sha256').update(worker)
        for (const { path, body } of kept) version.update(path).update(body)
        const files = kept.map(({ path }) => (path === '/index.html' ? '/' : path)).sort()
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker
            .replace('__VERSION__', version.digest('hex').slice(0, 12))
            .replace('__FILES__', JSON.stringify(files))
            .replace('__ENGINE_PATHS__', JSON.stringify(ENGINE_PATHS)),
        })
      },
    },
  }
}
