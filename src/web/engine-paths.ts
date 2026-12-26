/**
 * Where the engines are served from.
 *
 * The version is in the path, so a new engine is a new address: a kept copy
 * can never be half of one version and half of another. The build fails if
 * this and the installed package disagree (`tools/engines.ts`).
 */
export const READ_VERSION = '7.0.0'
export const READ_PATH = `/read/${READ_VERSION}/`

/** What opens a PDF. */
export const PDF_VERSION = '6.5.438'
export const PDF_PATH = `/pdf/${PDF_VERSION}/`
/** Needed for any PDF, so kept ahead. Fonts and alphabets come when one asks. */
export const PDF_FILES: readonly string[] = [
  'pdf.worker.min.mjs',
  'wasm/jbig2.wasm',
  'wasm/openjpeg.wasm',
  'wasm/qcms_bg.wasm',
]

/** What turns an iPhone's photo into one this browser can open. */
export const HEIC_VERSION = '1.23.7'
export const HEIC_PATH = `/heic/${HEIC_VERSION}/`
export const HEIC_FILES: readonly string[] = ['worker.js', 'libheif.js', 'libheif.wasm']

/** What reads a barcode, where the browser cannot do it itself. */
export const CODE_VERSION = '3.1.9'
export const CODE_PATH = `/code/${CODE_VERSION}/`
export const CODE_FILE = 'zxing_reader.wasm'

export const ENGINE_PATHS: readonly string[] = [READ_PATH, PDF_PATH, HEIC_PATH, CODE_PATH]
