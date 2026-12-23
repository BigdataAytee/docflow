/** Writes `sw.js` beside the build it keeps, listing exactly that build. */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Plugin } from 'vite'

import { ENGINE_PATHS } from '../src/web/engine-paths'

/** Cloudflare Pages refuses a file over this, and with it the whole deploy. */
export const HOST_FILE_LIMIT = 25 * 1024 * 1024

const root = (...parts: string[]): string => join(process.cwd(), ...parts)

export const offline = (): Plugin => ({
  name: 'docflow-offline',
  apply: 'build',
  generateBundle: {
    // Last, so what the other plugins add is here to be counted.
    order: 'post',
    handler(_options, bundle) {
      const served = Object.values(bundle).map((file) => ({
        path: `/${file.fileName}`,
        body: file.type === 'chunk' ? file.code : file.source,
      }))
      for (const { path, body } of served) {
        if (Buffer.byteLength(body) > HOST_FILE_LIMIT) this.error(`${path} is over the host's 25 MB limit`)
      }
      const publicFiles = readdirSync(root('public')).map((name) => ({
        path: `/${name}`,
        body: readFileSync(root('public', name)),
      }))
      const kept = [...served, ...publicFiles].filter(
        ({ path }) =>
          path !== '/_headers' &&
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
})
