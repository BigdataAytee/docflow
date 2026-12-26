/**
 * The reading engine, served from our own site (§N, §P).
 *
 * Left alone, Tesseract fetches its engine and its language from a CDN: a
 * network dependency, and a third party told every time somebody scans. These
 * are copied from the pinned packages instead, so the app can keep them for
 * offline use and the policy can go on allowing scripts from nowhere else.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import type { Plugin } from 'vite'

import { CODE_FILE, CODE_PATH, CODE_VERSION, HEAR_PATH, HEIC_PATH, HEIC_VERSION, PDF_FILES, PDF_PATH, PDF_VERSION, READ_PATH, READ_VERSION } from '../src/web/engine-paths'
import { hearingFiles } from './hearing'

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

/** What opens a PDF: its worker, and the alphabets and fonts some files ask for. */
export function pdfFiles(): Readonly<Record<string, string>> {
  const from = packageDir('pdfjs-dist')
  const installed = (require('pdfjs-dist/package.json') as { version: string }).version
  if (installed !== PDF_VERSION) {
    throw new Error(`src/web/engine-paths.ts says ${PDF_VERSION}; pdfjs-dist is ${installed}`)
  }
  const at = PDF_PATH.slice(1)
  const all = ['cmaps', 'standard_fonts'].flatMap((dir) =>
    readdirSync(join(from, dir)).map((name) => `${dir}/${name}`),
  )
  return Object.fromEntries(
    [...PDF_FILES, ...all].map((name) => [
      `${at}${name}`,
      join(from, name.startsWith('pdf.') ? `legacy/build/${name}` : name),
    ]),
  )
}

/** What opens an iPhone's photo. */
export function heicFiles(): Readonly<Record<string, string>> {
  const from = packageDir('libheif-js')
  const installed = (require('libheif-js/package.json') as { version: string }).version
  if (installed !== HEIC_VERSION) {
    throw new Error(`src/web/engine-paths.ts says ${HEIC_VERSION}; libheif-js is ${installed}`)
  }
  const at = HEIC_PATH.slice(1)
  return {
    [`${at}worker.js`]: join(process.cwd(), 'tools/heic-worker.js'),
    [`${at}libheif.js`]: join(from, 'libheif-wasm/libheif.js'),
    [`${at}libheif.wasm`]: join(from, 'libheif-wasm/libheif.wasm'),
    [`${at}LICENSE`]: join(from, 'libheif/LICENSE'),
  }
}

/** What reads a barcode where the browser cannot. */
export function codeFiles(): Readonly<Record<string, string>> {
  const from = join(process.cwd(), 'node_modules/zxing-wasm')
  const installed = (JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')) as { version: string }).version
  if (installed !== CODE_VERSION) {
    throw new Error(`src/web/engine-paths.ts says ${CODE_VERSION}; zxing-wasm is ${installed}`)
  }
  const at = CODE_PATH.slice(1)
  return { [at + CODE_FILE]: join(from, 'dist/reader', CODE_FILE), [`${at}LICENSE`]: join(from, 'LICENSE') }
}

export const engines = (): Plugin => ({
  name: 'docflow-engines',
  configureServer(server) {
    const files = { ...engineFiles(), ...pdfFiles(), ...heicFiles(), ...codeFiles() }
    let hearing: ReturnType<typeof hearingFiles> | undefined
    server.middlewares.use((request, response, next) => {
      const path = (request.url ?? '').split('?')[0] ?? ''
      if (path.startsWith(HEAR_PATH)) {
        // Fetched the first time somebody speaks, not every time dev starts.
        hearing ??= hearingFiles()
        const body = hearing[path.slice(1)]
        if (body === undefined) return next()
        if (path.endsWith('.mjs')) response.setHeader('content-type', 'text/javascript')
        if (path.endsWith('.wasm')) response.setHeader('content-type', 'application/wasm')
        return response.end(body)
      }
      const file = files[path.replace(/^\//, '')]
      if (file === undefined) return next()
      if (/\.m?js$/.test(file)) response.setHeader('content-type', 'text/javascript')
      response.end(readFileSync(file))
    })
  },
  generateBundle() {
    for (const [fileName, file] of Object.entries({ ...engineFiles(), ...pdfFiles(), ...heicFiles(), ...codeFiles() })) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(file) })
    }
    for (const [fileName, source] of Object.entries(hearingFiles())) {
      this.emitFile({ type: 'asset', fileName, source })
    }
  },
})
