/**
 * Getting words off a phone without them leaving it (§N).
 *
 * Two ways in — speaking and photographing — and one rule over both: the
 * recognition happens ON THE DEVICE or it does not happen. §N is explicit
 * that there is no cloud carve-out here and no silent fallback, and this is
 * the boundary where that either holds or quietly stops holding.
 *
 * WHY A PORT AND NOT A PLUGIN CALL. The platform engines are the part that
 * cannot be tested here: Android's recogniser and ML Kit need a phone. What
 * CAN be tested is everything this project actually promises — that a refusal
 * is reported as a refusal, that an engine which can only work online is
 * treated as unavailable rather than used, that nothing reaches a draft
 * without confirmation. Those are decisions about results, so they live
 * behind an interface and the phone supplies the results.
 *
 * THE DANGEROUS CASE, named so it cannot be forgotten: Android's
 * `SpeechRecognizer` will happily transcribe by sending audio to a server,
 * and it is the DEFAULT. A phone that cannot do it on-device must report
 * `not_on_device` — never fall through, never "try online just this once".
 * §N: "an unsupported device is described as unsupported, never relabelled
 * 'needs internet'". The same sentence applies here with the sign flipped:
 * a device that would need internet is not quietly given it.
 *
 * THE ONE EXCEPTION is named and lives in `online.ts`: the pictures of
 * enquiries, which the owner decided on 23 Dec 2026 are read online first.
 *
 * REASONS ARE CODES, NEVER SENTENCES (Rule #4, §S). The words belong to the
 * catalogue; a port that returned "Microphone permission denied" would be a
 * port that decided what language the app speaks.
 */

/**
 * Why a capture could not happen. Each is a different thing to say to
 * somebody, which is why they are not collapsed into one failure.
 */
export type CaptureRefusal =
  /** Not a phone — a browser has no on-device engine to promise anything. */
  | 'not_native'
  /** The person said no to the microphone or the camera. */
  | 'no_permission'
  /** There is no microphone, or something else is using it. */
  | 'no_microphone'
  /** The one-time download did not finish. */
  | 'no_connection'
  /**
   * The phone can only do this by sending audio or an image away.
   *
   * The one §N exists for. Reported rather than worked around.
   */
  | 'not_on_device'
  /** Nothing installed that can do it at all — no recogniser, no ML Kit. */
  | 'no_engine'
  /** They backed out. Not a failure, and never reported as one. */
  | 'cancelled'
  /** It ran and heard or saw nothing usable. */
  | 'nothing_captured'
  /** The engine itself failed. The only case that carries a cause. */
  | 'engine_failed'

export class CaptureError extends Error {
  constructor(
    readonly refusal: CaptureRefusal,
    /** For the log, never for the screen — the words are the catalogue's. */
    override readonly cause?: string,
  ) {
    super(refusal)
    this.name = 'CaptureError'
  }
}

/** Whether a capture route can run at all, asked before anything is offered. */
export type Availability = { readonly ok: true } | { readonly ok: false; readonly why: CaptureRefusal }

export const available = (): Availability => ({ ok: true })
export const unavailable = (why: CaptureRefusal): Availability => ({ ok: false, why })

/**
 * What came back from the phone.
 *
 * TEXT ONLY, and that is structural. §N: "pasted and OCR text is data, never
 * instructions" — nothing downstream of this can be steered by what was said
 * or photographed, because the only thing that crosses this boundary is a
 * string that goes into the deterministic extractor. There is no model here
 * with a prompt to poison.
 */
export interface Captured {
  readonly text: string
  /**
   * Whether the words came back complete or the engine gave up part-way.
   *
   * §N's "failure always offers Continue manually WITH WHATEVER WAS
   * RECOVERED": a half-heard sentence is worth more than an error, so a
   * partial result is returned rather than thrown away.
   */
  readonly partial: boolean
  /** Some of it is probably wrong: `readImage` again with `again`. */
  readonly unsure?: boolean
  /** Most of it is probably wrong, as it is for writing by hand. */
  readonly poor?: boolean
  /** Where each word sits on the picture, from a reader that says. */
  readonly words?: readonly SeenWord[]
}

/** A word and its box, as fractions of the picture's own size. */
export interface SeenWord {
  readonly t: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Speaking. */
export interface SpeechPort {
  /**
   * ON-DEVICE ONLY, checked rather than hoped for.
   *
   * Asked before the button is offered, so a phone that cannot do this shows
   * a plain explanation instead of a control that fails when pressed — §N's
   * "never a dead button".
   */
  availability(): Promise<Availability>
  /**
   * What has to be fetched before the first time, once. Absent when nothing
   * does. Never fetched without being asked: it is somebody's data allowance.
   */
  readonly download?: {
    readonly bytes: number
    held(): Promise<boolean>
    fetch(onProgress: (fraction: number) => void): Promise<void>
  }
  /** Listens once. Rejects with `CaptureError`; never resolves to an error. */
  listen(options: {
    readonly locale: string
    /** What this business calls its documents, so they are heard as that. */
    readonly words?: readonly string[]
    /** The microphone is on: speaking before this is speaking to nobody. */
    readonly onListening?: () => void
    /** It is off again, and the words are being worked out. */
    readonly onHeard?: () => void
  }): Promise<Captured>
  /** "I have finished." Safe to call when nothing is listening. */
  stop(): Promise<void>
  /** "Never mind." The microphone goes off and nothing comes back. */
  cancel?(): void
}

/** Reading a picture the app already holds. */
export interface TextRecognitionPort {
  availability(): Promise<Availability>
  /** Something is about to be read: get ready. Safe to call at any time. */
  warm?(): void
  /**
   * Choosing the picture is the screen's job, not this port's: a browser only
   * opens a camera from somebody's own tap, and both callers keep the picture
   * anyway, to be checked against what was read.
   */
  readImage(options: {
    readonly dataUrl: string
    /** The same picture as it arrived, when that is larger than what is kept. */
    readonly from?: Blob
    /** Every word it thinks it saw, however unsure: for searching, not for filling in. */
    readonly everything?: boolean
    /** A second look, at another size, for the words the first one stumbled on. */
    readonly again?: boolean
    /** How far along it is, from 0 to 1. Never goes back. */
    readonly onProgress?: (fraction: number) => void
    /** Given up on: let go of the engine, so the next picture has one that works. */
    readonly signal?: AbortSignal
  }): Promise<Captured>
}

export interface CapturePorts {
  readonly speech: SpeechPort
  readonly text: TextRecognitionPort
}

/** Ports that say no, for a device with nothing to run. */
export const unavailablePorts = (why: CaptureRefusal = 'no_engine'): CapturePorts => ({
  speech: {
    availability: () => Promise.resolve(unavailable(why)),
    listen: () => Promise.reject(new CaptureError(why)),
    stop: () => Promise.resolve(),
  },
  text: {
    availability: () => Promise.resolve(unavailable(why)),
    readImage: () => Promise.reject(new CaptureError(why)),
  },
})
