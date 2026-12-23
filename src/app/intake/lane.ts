/** Work done in turn, behind whatever somebody is doing. */

export interface Lane {
  /** Runs when everything before it has. `later` goes behind all that does not. */
  add(job: () => Promise<void>, later?: boolean): void
}

/** `width` is how many go at once, asked afresh each time one could start. */
export function lane(width: () => number = () => 1): Lane {
  const first: (() => Promise<void>)[] = []
  const last: (() => Promise<void>)[] = []
  let running = 0

  const run = (): void => {
    while (running < Math.max(1, width())) {
      // What can wait goes when there is nothing else, not beside it.
      const job = first.shift() ?? (running === 0 ? last.shift() : undefined)
      if (job === undefined) return
      running += 1
      // One that fails has said so itself, and must not hold up the next.
      void job()
        .catch((cause: unknown) => console.warn('Left undone:', cause))
        .finally(() => {
          running -= 1
          run()
        })
    }
  }

  return {
    add(job, later = false) {
      ;(later ? last : first).push(job)
      run()
    },
  }
}
