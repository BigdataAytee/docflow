/**
 * Listening, in this browser (§N).
 *
 * The browser's own dictation sends the recording to its maker, so it is not
 * used. The sound is recorded here, turned into words here by a model kept on
 * this device, and dropped. It is never written down and never sent.
 */

import { ENGINE_CACHE, HEAR_BYTES, HEAR_FILES, HEAR_PATH } from '../../web/engine-paths'
import { CaptureError, type Captured, type SpeechPort, available, unavailable } from './port'

/** The model hears thirty seconds at a time; past that it would drop the start. */
const LONGEST_MS = 28_000
const RATE = 16_000
/** Quieter than this throughout is a microphone nobody spoke into. */
const SILENCE = 0.01
const IDLE_MS = 60_000

let worker: Worker | null = null
let idle: ReturnType<typeof setTimeout> | undefined
let finish: ((why: 'done' | 'cancelled') => void) | null = null

function wake(): Worker {
  clearTimeout(idle)
  if (worker === null) {
    worker = new Worker(new URL('./hear.worker.ts', import.meta.url), { type: 'module' })
    worker.postMessage(null)
  }
  return worker
}

/** Some hundred megabytes a cheap phone needs back. */
const rest = (): void => {
  clearTimeout(idle)
  idle = setTimeout(() => {
    worker?.terminate()
    worker = null
  }, IDLE_MS)
}

const open = (): Promise<Cache> | undefined => globalThis.caches?.open(ENGINE_CACHE)
const urls = (): string[] =>
  Object.keys(HEAR_FILES).map((name) => new URL(HEAR_PATH + name, location.origin).href)

async function record(onListening?: () => void): Promise<Blob> {
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // What cleans a call for a person's ear blurs the words for the model:
      // with the filters on, "bags of cement" came back "bags have cemented".
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    })
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : ''
    throw new CaptureError(name === 'NotAllowedError' ? 'no_permission' : 'no_microphone', String(cause))
  }
  try {
    const recorder = new MediaRecorder(stream)
    const parts: Blob[] = []
    return await new Promise<Blob>((resolve, reject) => {
      let why: 'done' | 'cancelled' = 'done'
      const limit = setTimeout(() => recorder.stop(), LONGEST_MS)
      finish = (reason) => {
        why = reason
        if (recorder.state !== 'inactive') recorder.stop()
      }
      recorder.ondataavailable = ({ data }) => parts.push(data)
      recorder.onerror = () => reject(new CaptureError('engine_failed', 'recorder'))
      recorder.onstop = () => {
        clearTimeout(limit)
        if (why === 'cancelled') reject(new CaptureError('cancelled'))
        else resolve(new Blob(parts, { type: recorder.mimeType }))
      }
      recorder.start()
      onListening?.()
    })
  } finally {
    finish = null
    // The browser's red dot goes out the moment they have finished.
    for (const track of stream.getTracks()) track.stop()
  }
}

/** Whatever the browser recorded, as the plain samples the model takes. */
async function samplesOf(recording: Blob): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, 1, RATE)
  const sound = await context.decodeAudioData(await recording.arrayBuffer())
  const samples = new Float32Array(sound.length)
  for (let channel = 0; channel < sound.numberOfChannels; channel += 1) {
    sound.getChannelData(channel).forEach((level, index) => {
      samples[index] = (samples[index] ?? 0) + level / sound.numberOfChannels
    })
  }
  return samples
}

const wordsIn = (samples: Float32Array, names: readonly string[]): Promise<string> =>
  new Promise((resolve, reject) => {
    const engine = wake()
    engine.onmessage = ({ data }: MessageEvent<{ text?: string; error?: string }>) => {
      if (data.text === undefined) reject(new CaptureError('engine_failed', data.error))
      else resolve(data.text.trim())
    }
    engine.onerror = (event) => reject(new CaptureError('engine_failed', event.message))
    engine.postMessage({ samples, names }, [samples.buffer])
  })

export const browserListener: SpeechPort = {
  availability: () =>
    Promise.resolve(
      typeof Worker === 'undefined' ||
        typeof WebAssembly === 'undefined' ||
        typeof MediaRecorder === 'undefined' ||
        typeof OfflineAudioContext === 'undefined' ||
        typeof navigator.mediaDevices?.getUserMedia !== 'function'
        ? unavailable('no_engine')
        : available(),
    ),

  download: {
    bytes: HEAR_BYTES,
    async held() {
      const cache = await open()
      if (cache === undefined) return false
      return (await Promise.all(urls().map((url) => cache.match(url)))).every((file) => file !== undefined)
    },
    async fetch(onProgress) {
      const cache = await open()
      let got = 0
      for (const url of urls()) {
        // What came before a lost connection is not paid for twice.
        const held = await cache?.match(url)
        if (held !== undefined) {
          got += (await held.blob()).size
          onProgress(got / HEAR_BYTES)
          continue
        }
        const answer = await fetch(url).catch(() => undefined)
        const isPage = answer?.headers.get('content-type')?.includes('text/html') ?? true
        if (answer?.body == null || !answer.ok || isPage) throw new CaptureError('no_connection')
        const parts: Uint8Array<ArrayBuffer>[] = []
        const reader = answer.body.getReader()
        try {
          for (let part = await reader.read(); !part.done; part = await reader.read()) {
            parts.push(part.value)
            got += part.value.length
            onProgress(Math.min(1, got / HEAR_BYTES))
          }
        } catch {
          throw new CaptureError('no_connection')
        }
        await cache?.put(
          url,
          new Response(new Blob(parts), {
            headers: { 'content-type': answer.headers.get('content-type') ?? 'application/octet-stream' },
          }),
        )
      }
    },
  },

  async listen({ words = [], onListening, onHeard }): Promise<Captured> {
    // Woken while they speak, so the wait afterwards is only the listening.
    wake()
    try {
      const recording = await record(onListening)
      onHeard?.()
      const samples = await samplesOf(recording)
      if (!samples.some((level) => Math.abs(level) > SILENCE)) throw new CaptureError('nothing_captured')
      const text = await wordsIn(samples, words)
      // "[BLANK_AUDIO]", "(engine revving)": it says so when it hears no words.
      if (text.replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim() === '') throw new CaptureError('nothing_captured')
      return { text, partial: false }
    } catch (cause) {
      if (cause instanceof CaptureError) throw cause
      throw new CaptureError('engine_failed', String(cause))
    } finally {
      rest()
    }
  },

  stop: () => {
    finish?.('done')
    return Promise.resolve()
  },
  cancel: () => finish?.('cancelled'),
}
