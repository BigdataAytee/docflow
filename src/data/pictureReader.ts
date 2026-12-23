/**
 * READING A PICTURE ON A SERVER, as the app sees it. Which server is the
 * business of `src/data/supabase`; there is one only where there is an account.
 */
export interface PictureWord {
  readonly t: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface ReadOnline {
  readonly text: string
  readonly words: readonly PictureWord[]
  /** 0 to 1: how sure the reader was of its words. */
  readonly sure: number
}

export interface ReadsUsed {
  /** Whether there is a key on the server at all. */
  readonly ready: boolean
  readonly used: number
  readonly limit: number
}

/** `no_key` and `spent` stay true for a while; the rest are worth another try. */
export class NotReadOnline extends Error {
  constructor(readonly reason: string) {
    super(`not read online: ${reason}`)
    this.name = 'NotReadOnline'
  }
}

export interface PictureReader {
  /** Rejects with `NotReadOnline`. */
  read(picture: Blob, signal: AbortSignal): Promise<ReadOnline>
  used(): Promise<ReadsUsed>
}
