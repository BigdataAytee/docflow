/**
 * Listening, by the browser's own speech service (owner, 26 Dec 2026).
 *
 * Chrome sends the sound to Google and Safari to Apple, so it needs a
 * connection, and the sheet and the privacy text both say where it goes. It
 * replaced a listening model of our own, which was fifty-eight megabytes.
 *
 * NOTHING IS WAITED FOR FOR EVER. Some browsers have the service and never
 * answer from it: a start and a finish are each given up on.
 */
import { CaptureError, type CaptureRefusal, type Captured, type SpeechPort, available, unavailable } from './port'

interface Heard {
  readonly results: ArrayLike<ArrayLike<{ readonly transcript: string }> & { readonly isFinal: boolean }>
}
export interface Recogniser {
  lang: string
  continuous: boolean
  interimResults: boolean
  onstart: (() => void) | null
  onresult: ((event: Heard) => void) | null
  onerror: ((event: { readonly error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type Make = new () => Recogniser

const service = (): Make | undefined => {
  const has = globalThis as { SpeechRecognition?: Make; webkitSpeechRecognition?: Make }
  return has.SpeechRecognition ?? has.webkitSpeechRecognition
}

/** Long enough to answer the browser's question about the microphone. */
const START_MS = 45_000
/** When there is no question to answer. */
const START_ALLOWED_MS = 10_000
/** From "I have finished" to the last words. */
const FINISH_MS = 8_000
const LONGEST_MS = 90_000

const WHY: Readonly<Record<string, CaptureRefusal>> = {
  'not-allowed': 'no_permission',
  'service-not-allowed': 'no_service',
  'language-not-supported': 'no_service',
  'audio-capture': 'no_microphone',
  network: 'no_connection',
  'no-speech': 'nothing_captured',
  aborted: 'cancelled',
}

/**
 * Everything heard so far, as one line. Chrome on Android repeats itself: each
 * piece holds all the ones before it, and joining them says it all twice.
 */
export function joined(pieces: readonly string[]): string {
  const same = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const kept: string[] = []
  for (const piece of pieces.map((each) => each.trim()).filter((each) => each !== '')) {
    const before = kept.at(-1)
    if (before !== undefined && `${same(piece)} `.startsWith(`${same(before)} `)) kept.pop()
    kept.push(piece)
  }
  return kept.join(' ')
}

let running: { readonly engine: Recogniser; readonly give: () => void; readonly drop: () => void } | null = null

export const browserListener: SpeechPort = {
  availability: () => Promise.resolve(service() === undefined ? unavailable('no_engine') : available()),

  listen: ({ locale, onListening, onWords }) =>
    new Promise<Captured>((resolve, reject) => {
      const Service = service()
      if (Service === undefined) return reject(new CaptureError('no_engine'))
      running?.drop()
      const engine = new Service()
      const [language = 'en', region] = locale.split('-')
      engine.lang = region === undefined ? language.toLowerCase() : `${language.toLowerCase()}-${region.toUpperCase()}`
      engine.continuous = true
      engine.interimResults = true

      let text = ''
      let wrong: CaptureRefusal | null = null
      let settled = false
      let late: ReturnType<typeof setTimeout>
      const longest = setTimeout(() => give(), LONGEST_MS)
      const end = (why?: CaptureRefusal): void => {
        if (settled) return
        settled = true
        clearTimeout(late)
        clearTimeout(longest)
        if (running?.engine === engine) running = null
        // Words that did arrive are worth more than the reason they stopped.
        if (why !== 'cancelled' && text !== '') resolve({ text, partial: why !== undefined })
        else reject(new CaptureError(why ?? 'nothing_captured'))
      }
      const drop = (): void => {
        end('cancelled')
        engine.abort()
      }
      function give(): void {
        clearTimeout(late)
        late = setTimeout(() => {
          end(text === '' ? 'nothing_captured' : undefined)
          engine.abort()
        }, FINISH_MS)
        engine.stop()
      }
      let started = false
      const never = (): void => {
        if (started) return
        end('no_service')
        engine.abort()
      }
      late = setTimeout(never, START_MS)
      void globalThis.navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(
        ({ state }) => state === 'granted' && setTimeout(never, START_ALLOWED_MS),
        () => undefined,
      )

      engine.onstart = () => {
        started = true
        clearTimeout(late)
        if (!settled) onListening?.()
      }
      engine.onresult = ({ results }) => {
        text = joined(Array.from(results, (result) => result[0]?.transcript ?? ''))
        onWords?.(text)
      }
      engine.onerror = ({ error }) => {
        wrong = WHY[error] ?? 'engine_failed'
      }
      // Always last, whether it went well or not.
      engine.onend = () => end(wrong ?? undefined)
      running = { engine, give, drop }
      try {
        engine.start()
      } catch (cause) {
        console.warn('The speech service would not start:', cause)
        end('engine_failed')
      }
    }),

  stop: () => {
    running?.give()
    return Promise.resolve()
  },
  cancel: () => running?.drop(),
}
