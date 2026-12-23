/**
 * The reading engine, served from our own site (§N, §P).
 *
 * Left alone, Tesseract fetches its engine and its language from a CDN: a
 * network dependency, and a third party told every time somebody scans. These
 * are copied from the pinned packages instead, so the app can keep them for
 * offline use and the policy can go on allowing scripts from nowhere else.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import type { Plugin } from 'vite'

import { READ_PATH, READ_VERSION } from '../src/web/engine-paths'

const require = createRequire(import.meta.url)
const packageDir = (name: string): string => dirname(require.resolve(`${name}/package.json`))

/** Served path → file. One core per kind of processor; a phone loads one. */
export function engineFiles(): Readonly<Record<string, string>> {
  const installed = (require('tesseract.js/package.json') as { version: string }).version
  if (installed !== READ_VERSION) {
    throw new Error(`src/web/engine-paths.ts says ${READ_VERSION}; tesseract.js is ${installed}`)
  }
  const at = READ_PATH.slice(1)
  const core = packageDir('tesseract.js-core')
  const cores = ['relaxedsimd-lstm', 'simd-lstm', 'lstm'].map((kind) => `tesseract-core-${kind}.wasm.js`)
  return {
    [`${at}worker.min.js`]: join(packageDir('tesseract.js'), 'dist/worker.min.js'),
    [`${at}eng.traineddata.gz`]: join(packageDir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'),
    ...Object.fromEntries(cores.map((name) => [`${at}${name}`, join(core, name)])),
  }
}

export const engines = (): Plugin => ({
  name: 'docflow-engines',
  configureServer(server) {
    const files = engineFiles()
    server.middlewares.use((request, response, next) => {
      const file = files[(request.url ?? '').split('?')[0]?.replace(/^\//, '') ?? '']
      if (file === undefined) return next()
      if (file.endsWith('.js')) response.setHeader('content-type', 'text/javascript')
      response.end(readFileSync(file))
    })
  },
  generateBundle() {
    for (const [fileName, file] of Object.entries(engineFiles())) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
    }
  },
})
