/**
 * The readers, packed into the page: the one-file demo has nothing beside it.
 *
 * `vite.demo.config.ts` puts this where `engines.ts` was. It is some ten
 * megabytes, and only the demo carries it.
 */
import pdfWorker from '../../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw'
import jbig2 from '../../node_modules/pdfjs-dist/wasm/jbig2.wasm?url'
import openjpeg from '../../node_modules/pdfjs-dist/wasm/openjpeg.wasm?url'
import qcms from '../../node_modules/pdfjs-dist/wasm/qcms_bg.wasm?url'
import english from '../../node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'
import readerCore from '../../node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js?raw'
import readerWorker from '../../node_modules/tesseract.js/dist/worker.min.js?raw'
import heif from '../../node_modules/libheif-js/libheif-wasm/libheif.js?raw'
import heifCore from '../../node_modules/libheif-js/libheif-wasm/libheif.wasm?url'
import heicWorker from '../../tools/heic-worker.js?raw'
import codeCore from '../../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm?url'
import DrawWorker from './draw.worker?worker&inline'
import type { WorkerOptions } from 'tesseract.js'

import type { PdfEngine } from './engines'

/** By hand: `fetch` on a data URL is still `fetch`, which the page may refuse. */
const bytesOf = (dataUrl: string): Uint8Array =>
  Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) => char.charCodeAt(0))

const script = (source: string): string =>
  URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))

/**
 * The engine first: the worker looks for one already there before it asks. The
 * language it always asks for, so the asking is answered here. (Its own way of
 * taking bytes instead loses the language's name on the way.)
 */
export const pictureEngine = (): Partial<WorkerOptions> => ({
  workerPath: script(
    `${readerCore}
const elsewhere = self.fetch
self.fetch = async (url, ...rest) => !String(url).endsWith('.traineddata.gz') ? elsewhere(url, ...rest) : new Response(Uint8Array.from(atob('${english.slice(english.indexOf(',') + 1)}'), (c) => c.charCodeAt(0)));
${readerWorker}`,
  ),
  langPath: 'packed',
})

export const heicEngine = (): Worker =>
  new Worker(
    script(`${heif}
self.packedHeif = Uint8Array.from(atob('${heifCore.slice(heifCore.indexOf(',') + 1)}'), (c) => c.charCodeAt(0));
${heicWorker}`),
  )

export const codeEngine = (): Readonly<Record<string, unknown>> => ({ wasmBinary: bytesOf(codeCore).buffer })

export const drawEngine = (): Worker => new DrawWorker()

const WASM: Readonly<Record<string, string>> = {
  'jbig2.wasm': jbig2,
  'openjpeg.wasm': openjpeg,
  'qcms_bg.wasm': qcms,
}

class Packed {
  fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const held = WASM[filename]
    return held === undefined
      ? Promise.reject(new Error(`${filename} is not in the demo`))
      : Promise.resolve(bytesOf(held))
  }
}

/**
 * As a plain script. A page with no origin of its own, which is what the demo
 * is shown in, may not start a module from a blob. The two things only a
 * module may say are its last line, and where it came from.
 */
const plain = pdfWorker
  .replace(/export\s*\{[^{}]*\};?\s*$/, '')
  .replace(/import\.meta\.url/g, 'self.location.href')

export const pdfEngine = (): PdfEngine => ({
  worker: () => new Worker(script(`(async () => {${plain}\n})()`)),
  options: { BinaryDataFactory: Packed, useWorkerFetch: false },
})
