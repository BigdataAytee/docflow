/**
 * The listening engine, served from our own site (§N, §P).
 *
 * The model is fetched ONCE, here, by the build: one exact revision, checked
 * against its hash, kept in `.cache`. Nobody using the app ever talks to the
 * place it came from.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import { HEAR_FILES, HEAR_PATH, HEAR_SPLIT } from '../src/web/engine-paths'

const MODEL =
  'https://huggingface.co/onnx-community/whisper-tiny.en/resolve/794207fec2761281fe63a23a94b7e9f53a4efbc1/'

const SHA256: Readonly<Record<string, string>> = {
  'config.json': '251ea843b5901a99efa58c0b99b8052c6019aa3e7d2baf46693a1128ff606233',
  'generation_config.json': '7b2e8451ed5f118e75fdd991409d72119d21d2fef1eba9723f68fb9c57fe5dc9',
  'preprocessor_config.json': 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
  'tokenizer.json': '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0',
  'tokenizer_config.json': '93879c3dccdd4b976f709acd85b44778873f30c275e67026f30ca1e4c975230c',
  'onnx/encoder_model_quantized.onnx': 'e93ec822f16a8fd264e7de972ad17d615ea7334b75a52d54c50c2e18dd503a25',
  [HEAR_SPLIT]: 'c0592d0749413c960569e1c7fb806b060d5d18f3ebad4a95cbf9a77dc6e9be52',
}

const CACHE = join(process.cwd(), '.cache/hearing')
const hashOf = (body: Buffer): string => createHash('sha256').update(body).digest('hex')

/** Prints a file's bytes. A process of its own, so the build can wait for it. */
const FETCH = `
const answer = await fetch(process.argv[1])
if (!answer.ok) throw new Error('HTTP ' + answer.status)
process.stdout.write(Buffer.from(await answer.arrayBuffer()))
`

function fetched(name: string): Buffer {
  const wanted = SHA256[name] ?? ''
  const kept = join(CACHE, wanted)
  if (existsSync(kept)) {
    const body = readFileSync(kept)
    if (hashOf(body) === wanted) return body
  }
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', FETCH, MODEL + name],
    // Behind a proxy, Node only uses it when told to.
    { env: { ...process.env, NODE_USE_ENV_PROXY: '1' }, maxBuffer: 64 * 1024 * 1024 },
  )
  if (status !== 0) {
    throw new Error(`The listening model could not be fetched (${name}):\n${stderr.toString()}`)
  }
  if (hashOf(stdout) !== wanted) throw new Error(`${MODEL}${name} is not the file this was built for`)
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(`${kept}.part`, stdout)
  renameSync(`${kept}.part`, kept)
  return stdout
}

/** Served path → its bytes. */
export function hearingFiles(): Readonly<Record<string, Buffer>> {
  const runtime = dirname(createRequire(import.meta.url).resolve('onnxruntime-web'))
  const bodies: Record<string, Buffer> = {}
  for (const name of Object.keys(SHA256)) {
    const body = fetched(name)
    if (name === HEAR_SPLIT) {
      const half = Math.ceil(body.length / 2)
      bodies[`${name}.0`] = body.subarray(0, half)
      bodies[`${name}.1`] = body.subarray(half)
    } else bodies[name] = body
  }
  for (const name of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
    bodies[name] = readFileSync(join(runtime, name))
  }
  for (const [name, body] of Object.entries(bodies)) {
    if (HEAR_FILES[name] !== body.length) {
      throw new Error(`src/web/engine-paths.ts says ${name} is ${HEAR_FILES[name]} bytes; it is ${body.length}`)
    }
  }
  return Object.fromEntries(Object.entries(bodies).map(([name, body]) => [`${HEAR_PATH.slice(1)}${name}`, body]))
}
