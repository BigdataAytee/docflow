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

/**
 * The listening engine: Whisper, the smallest English one, and what runs it.
 *
 * The size is what somebody is told before their data allowance is spent on
 * it, and the build fails if it stops being true (`tools/hearing.ts`).
 */
// Named for both versions: a new one of either has to be a new path.
export const HEAR_PATH = '/hear/whisper-tiny.en-794207f-ort-1.31.0-dev.20260914/'

/** A host takes no file over 25 MB, so the largest is served in two halves. */
export const HEAR_SPLIT = 'onnx/decoder_model_merged_quantized.onnx'

export const HEAR_FILES: Readonly<Record<string, number>> = {
  'config.json': 2_197,
  'generation_config.json': 1_646,
  'preprocessor_config.json': 339,
  'tokenizer.json': 2_405_679,
  'tokenizer_config.json': 282_662,
  'onnx/encoder_model_quantized.onnx': 10_124_993,
  [`${HEAR_SPLIT}.0`]: 15_359_429,
  [`${HEAR_SPLIT}.1`]: 15_359_429,
  'ort-wasm-simd-threaded.mjs': 24_381,
  'ort-wasm-simd-threaded.wasm': 14_264_838,
}

export const HEAR_BYTES = Object.values(HEAR_FILES).reduce((sum, size) => sum + size, 0)

/** Where `tools/offline/sw.js` keeps engines, and the page may keep them too. */
export const ENGINE_CACHE = 'docflow-engines'

export const ENGINE_PATHS: readonly string[] = [READ_PATH, PDF_PATH, HEIC_PATH, CODE_PATH, HEAR_PATH]
