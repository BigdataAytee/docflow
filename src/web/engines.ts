/**
 * Where the readers get their parts: our own site (`tools/engines.ts`).
 *
 * One file, because the one-file demo has no site beside it and swaps this
 * for `engines.demo.ts`. What reads is the same code either way.
 */
import type { WorkerOptions } from 'tesseract.js'

import { CODE_FILE, CODE_PATH, HEIC_PATH, PDF_PATH, READ_PATH } from './engine-paths'

const at = (path: string): string => new URL(path, globalThis.location.origin).href

export const pictureEngine = (): Partial<WorkerOptions> => ({
  workerPath: at(`${READ_PATH}worker.min.js`),
  corePath: at(READ_PATH),
  langPath: at(READ_PATH),
})

export const heicEngine = (): Worker => new Worker(at(`${HEIC_PATH}worker.js`))

/** What the barcode reader is told about where its engine is. */
export const codeEngine = (): Readonly<Record<string, unknown>> => ({ locateFile: () => at(CODE_PATH + CODE_FILE) })

export const drawEngine = (): Worker => new Worker(new URL('./draw.worker.ts', import.meta.url), { type: 'module' })

export interface PdfEngine {
  readonly worker: () => Worker
  /** What pdf.js is told about where the rest is. */
  readonly options: Readonly<Record<string, unknown>>
}

export const pdfEngine = (): PdfEngine => ({
  worker: () => new Worker(at(`${PDF_PATH}pdf.worker.min.mjs`), { type: 'module' }),
  options: {
    wasmUrl: at(`${PDF_PATH}wasm/`),
    cMapUrl: at(`${PDF_PATH}cmaps/`),
    standardFontDataUrl: at(`${PDF_PATH}standard_fonts/`),
  },
})
