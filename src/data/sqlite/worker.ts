/**
 * The records' worker, started before anything asks for it.
 *
 * It has most of a megabyte of database to fetch, and used to begin only once
 * the whole app had arrived and asked. `boot.ts` starts it first; whoever
 * opens the records takes that one.
 */
let early: Worker | null = null

const start = (): Worker => new Worker(new URL('./store.worker.ts', import.meta.url), { type: 'module' })

export function startEarly(): void {
  if (typeof Worker !== 'undefined') early = start()
}

export function takeWorker(): Worker {
  const held = early ?? start()
  early = null
  return held
}
