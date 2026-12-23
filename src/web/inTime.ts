/**
 * NOTHING IS WAITED FOR FOR EVER.
 *
 * A worker that never started, a picture the browser never finishes opening, a
 * file that is still in somebody's cloud: none of them says so. Each just does
 * not answer, and whoever waited for it waited until the app was closed.
 */

export class TookTooLong extends Error {
  constructor() {
    super('took too long')
    this.name = 'TookTooLong'
  }
}

/** Longer than any one step takes, on a slow phone. */
const PATIENCE_MS = 90_000

/** The same work, or a refusal. */
export const inTime = <T,>(work: Promise<T>, ms = PATIENCE_MS): Promise<T> =>
  whileMoving(() => work, { quiet: ms, most: ms })

export interface Patience {
  /** Given up on when it has got no further for this long. */
  readonly quiet: number
  /** And after this, however well it is going. */
  readonly most: number
}

/**
 * Work that says how it is getting on. `moved` starts the quiet clock again;
 * `signal` tells the work it has been given up on, so it can be stopped rather
 * than left in the way of the next.
 */
export function whileMoving<T>(
  work: (signal: AbortSignal, moved: (nextQuiet?: number) => void) => Promise<T>,
  { quiet, most }: Patience,
): Promise<T> {
  const stop = new AbortController()
  return new Promise<T>((done, failed) => {
    const late = (): void => {
      failed(new TookTooLong())
      stop.abort()
    }
    const end = setTimeout(late, most)
    let still = setTimeout(late, quiet)
    const moved = (nextQuiet = quiet): void => {
      clearTimeout(still)
      if (!stop.signal.aborted) still = setTimeout(late, nextQuiet)
    }
    void work(stop.signal, moved)
      .then(done, failed)
      .finally(() => {
        clearTimeout(end)
        clearTimeout(still)
        // A late "moved" must not start it again.
        stop.abort()
      })
  })
}
