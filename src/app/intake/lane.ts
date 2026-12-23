/** Work done one piece at a time, behind whatever somebody is doing. */

export interface Lane {
  /** Runs when everything before it has. `later` goes behind all that does not. */
  add(job: () => Promise<void>, later?: boolean): void
}

export function lane(): Lane {
  const first: (() => Promise<void>)[] = []
  const last: (() => Promise<void>)[] = []
  let running = false

  const run = async (): Promise<void> => {
    if (running) return
    running = true
    for (let job = first.shift() ?? last.shift(); job !== undefined; job = first.shift() ?? last.shift()) {
      // One that fails has said so itself, and must not hold up the next.
      await job().catch((cause: unknown) => console.warn('Left undone:', cause))
    }
    running = false
  }

  return {
    add(job, later = false) {
      ;(later ? last : first).push(job)
      void run()
    },
  }
}
