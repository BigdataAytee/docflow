/**
 * Speech to words, off the screen's own thread so nothing freezes.
 *
 * Every file comes from our own site, and from this device after the first
 * time. The library's own habit is to ask a model host; that is switched off.
 */
import { type AutomaticSpeechRecognitionPipeline, type Tensor, env, pipeline } from '@huggingface/transformers'

import { ENGINE_CACHE, HEAR_PATH, HEAR_SPLIT } from '../../web/engine-paths'

const NAME = 'whisper'

const at = (file: string): string => new URL(`${HEAR_PATH}${file}`, self.location.origin).href

const file = async (name: string): Promise<Response> => {
  const url = at(name)
  // Absent in a private window; then it is fetched each time.
  const held = await globalThis.caches?.open(ENGINE_CACHE).then((cache) => cache.match(url))
  const answer = held ?? (await fetch(url))
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`)
  return answer
}

env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = '/'
env.useBrowserCache = false
env.useWasmCache = false
env.useCustomCache = true
env.customCache = {
  async match(request: string) {
    const name = request.split(`${NAME}/`)[1]
    if (name === undefined) return undefined
    if (name !== HEAR_SPLIT) return file(name).catch(() => undefined)
    const halves = await Promise.all([file(`${name}.0`), file(`${name}.1`)])
    return new Response(new Blob(await Promise.all(halves.map((half) => half.blob()))))
  },
  put: () => Promise.resolve(),
}

let engine: Promise<AutomaticSpeechRecognitionPipeline> | null = null

const start = (): Promise<AutomaticSpeechRecognitionPipeline> => {
  engine ??= (async () => {
    const wasm = env.backends.onnx.wasm
    if (wasm === undefined) throw new Error('no engine')
    wasm.wasmPaths = { mjs: at('ort-wasm-simd-threaded.mjs'), wasm: at('ort-wasm-simd-threaded.wasm') }
    // More needs headers that would cut the app off from its sign-in helpers.
    wasm.numThreads = 1
    return pipeline('automatic-speech-recognition', NAME, { dtype: 'q8', device: 'wasm' })
  })()
  engine.catch(() => {
    engine = null
  })
  return engine
}

/** A recording, and what this business calls its documents. */
interface Spoken {
  readonly samples: Float32Array
  readonly names: readonly string[]
}

/**
 * The words of the trade, said to it beforehand: with them it hears an invoice
 * and "naira" where it otherwise hears "In ways" and "Nara". The names of the
 * documents come with the recording, because only the locale knows them.
 *
 * NEVER A NUMBER OR A NAME. Told "Okafor", it heard Okafor when somebody said
 * Okoro; told "20 bags", it would hear twenty.
 */
const TRADE = 'Bags, cartons, rolls, lengths, yards, naira each.'

const words = async (
  listener: AutomaticSpeechRecognitionPipeline,
  { samples, names }: Spoken,
): Promise<string> => {
  const { model, processor, tokenizer } = listener
  const tokens = (text: string): number[] => tokenizer.encode(text, { add_special_tokens: false })
  const said = [...tokens('<|startofprev|>'), ...tokens(` ${names.join(', ')}. ${TRADE}`), ...tokens('<|startoftranscript|><|notimestamps|>')]
  const heard = (await model.generate({
    ...((await processor?.(samples)) as object),
    decoder_input_ids: said,
    max_new_tokens: 200,
  } as Parameters<typeof model.generate>[0])) as Tensor
  const ids = (heard.tolist() as (number | bigint)[][])[0] ?? []
  return tokenizer.decode(ids.slice(said.length).map(Number), { skip_special_tokens: true })
}

self.onmessage = async ({ data }: MessageEvent<Spoken | null>) => {
  try {
    const listener = await start()
    // Null only wakes it, while the person is still speaking.
    if (data === null) return
    self.postMessage({ text: await words(listener, data) })
  } catch (cause) {
    if (data !== null) self.postMessage({ error: String(cause) })
  }
}
