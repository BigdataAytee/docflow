/** Whether nobody answered, which is worth another try, or somebody said no, which is not. */
import { TookTooLong } from '../../web/inTime'

const UNREACHED = /failed to fetch|networkerror|network ?request failed|load failed|fetch failed|connection|timed? ?out|aborted|took too long|jwt expired|bad gateway|gateway time|service unavailable|upstream/i

export const unreached = (cause: unknown): boolean =>
  cause instanceof TookTooLong || UNREACHED.test(cause instanceof Error ? cause.message : String(cause))

/** A second, two, four, and never more than half a minute apart. */
export const backoff = (tries: number): number => Math.min(30_000, 1_000 * 2 ** tries)

/** Cut short when the connection comes back. */
export const pause = (ms: number): Promise<void> =>
  new Promise((done) => {
    const end = (): void => {
      clearTimeout(timer)
      globalThis.removeEventListener?.('online', end)
      done()
    }
    const timer = setTimeout(end, ms)
    globalThis.addEventListener?.('online', end)
  })

/** Asked again when nobody answered. Safe for whatever carries a key of its own (§M). */
export async function patiently<T>(work: () => Promise<T>, tries = 5): Promise<T> {
  for (let tried = 0; ; tried += 1) {
    try {
      return await work()
    } catch (cause) {
      if (!unreached(cause) || tried + 1 >= tries) throw cause
      await pause(backoff(tried))
    }
  }
}
