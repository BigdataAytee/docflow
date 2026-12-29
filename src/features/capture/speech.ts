/**
 * Listening, by the browser's own speech service (owner, 26 Dec 2026).
 *
 * Chrome sends the sound to Google and Safari to Apple, so it needs a
 * connection, and the sheet and the privacy text both say where it goes. It
 * replaced a listening model of our own, which was fifty-eight megabytes.
 *
 * NOTHING IS WAITED FOR FOR EVER. Some browsers have the service and never
 * answer from it: a start and a finish are each given up on.
 *
 * AND IT IS THE PERSON WHO FINISHES. A phone stops listening at every pause, and
 * that was taken for the end (owner, 29 Dec 2026): it is started again, and the
 * words added to, until they tap, or say nothing for a good while.
 */
import { CaptureError, type CaptureRefusal, type Captured, type SpeechPort, available, unavailable } from './port'

interface Heard {
  readonly results: ArrayLike<ArrayLike<{ readonly transcript: string; readonly confidence?: number }> & { readonly isFinal: boolean }>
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
const LONGEST_MS = 300_000
/** Nothing said for this long, and it is taken as finished. */
const QUIET_MS = 25_000
/** The last word is still in the air when the finger comes off. */
const LAST_WORD_MS = 350
/** Between one turn and the next: any longer and a word falls in. */
const REST_MS = 60
/** Several turns in a row over before anybody could speak: it is not working. */
const A_TURN_MS = 700
const SHORT_TURNS = 4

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

/** Android writes each try at a sentence as a finished one of no confidence: "I went", then "I want two". The last try is the one. */
function unrepeated(results: Heard['results']): string[] {
  const first = (text: string): string => text.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  const all = Array.from(results, (result) => ({ said: result[0]?.transcript ?? '', unsure: result.isFinal && result[0]?.confidence === 0 }))
  return all.filter(({ said, unsure }, at) => !(unsure && all[at + 1] !== undefined && first(all[at + 1]?.said ?? '') === first(said))).map(({ said }) => said)
}

let running: { readonly give: () => void; readonly drop: () => void } | null = null

export const browserListener: SpeechPort = {
  availability: () => Promise.resolve(service() === undefined ? unavailable('no_engine') : available()),

  listen: ({ locale, onListening, onWords }) =>
    new Promise<Captured>((resolve, reject) => {
      const Service = service()
      if (Service === undefined) return reject(new CaptureError('no_engine'))
      running?.drop()
      const [language = 'en', region] = locale.split('-')
      let lang = region === undefined ? language.toLowerCase() : `${language.toLowerCase()}-${region.toUpperCase()}`

      let engine: Recogniser
      /** What the turns before this one heard: a phone ends a turn at every breath. */
      let before = ''
      let text = ''
      let settled = false
      let finishing = false
      let resting = false
      let isOn = false
      let short = 0
      let late: ReturnType<typeof setTimeout>
      let quiet: ReturnType<typeof setTimeout>
      const longest = setTimeout(() => give(), LONGEST_MS)
      const end = (why?: CaptureRefusal): void => {
        if (settled) return
        settled = true
        for (const each of [late, quiet, longest]) clearTimeout(each)
        if (running === mine) running = null
        // Words that did arrive are worth more than the reason they stopped.
        if (why !== 'cancelled' && text !== '') resolve({ text, partial: why !== undefined })
        else reject(new CaptureError(why ?? 'nothing_captured'))
      }
      const drop = (): void => {
        end('cancelled')
        engine.abort()
      }
      function give(): void {
        if (settled || finishing) return
        finishing = true
        clearTimeout(late)
        clearTimeout(quiet)
        // Between two turns there is nothing to stop, and nothing more is coming.
        if (resting) return end()
        const last = engine
        late = setTimeout(() => {
          last.stop()
          late = setTimeout(() => {
            end()
            last.abort()
          }, FINISH_MS)
        }, LAST_WORD_MS)
      }
      const never = (): void => {
        if (isOn || settled) return
        end('no_service')
        engine.abort()
      }
      /** Nobody has said anything for a while: they have finished, or have gone. */
      const stillTalking = (): void => {
        clearTimeout(quiet)
        if (!finishing) quiet = setTimeout(give, QUIET_MS)
      }
      const again = (): void => {
        resting = true
        late = setTimeout(() => {
          resting = false
          turn()
        }, REST_MS)
      }

      const turn = (): void => {
        if (settled) return
        const mineNow = new Service()
        engine = mineNow
        mineNow.lang = lang
        mineNow.continuous = true
        mineNow.interimResults = true
        const from = Date.now()
        let wrong: CaptureRefusal | null = null
        mineNow.onstart = () => {
          if (settled) return
          if (!finishing) clearTimeout(late)
          if (isOn) return
          isOn = true
          stillTalking()
          onListening?.()
        }
        mineNow.onresult = ({ results }) => {
          if (settled) return
          text = [before, joined(unrepeated(results))].filter((each) => each !== '').join(' ')
          short = 0
          stillTalking()
          onWords?.(text)
        }
        mineNow.onerror = ({ error }) => {
          wrong = WHY[error] ?? 'engine_failed'
          // This English is not one it knows: any English is better than none.
          if (error === 'language-not-supported' && lang.includes('-')) {
            lang = lang.split('-')[0] ?? lang
            wrong = 'nothing_captured'
          }
        }
        // Always last, whether it went well or not. Only the person says when it is finished.
        mineNow.onend = () => {
          if (settled || engine !== mineNow) return
          if (finishing) return end(wrong === 'nothing_captured' ? undefined : (wrong ?? undefined))
          if (wrong !== null && wrong !== 'nothing_captured') return end(wrong)
          short = Date.now() - from < A_TURN_MS ? short + 1 : 0
          if (short >= SHORT_TURNS) return end(wrong ?? undefined)
          before = text
          again()
        }
        try {
          mineNow.start()
        } catch (cause) {
          console.warn('The speech service would not start:', cause)
          end('engine_failed')
        }
      }
      const mine = { give, drop }
      running = mine
      late = setTimeout(never, START_MS)
      void globalThis.navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(
        ({ state }) => state === 'granted' && setTimeout(never, START_ALLOWED_MS),
        () => undefined,
      )
      turn()
    }),

  stop: () => {
    running?.give()
    return Promise.resolve()
  },
  cancel: () => running?.drop(),
}
