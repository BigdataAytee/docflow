/** What is waiting to be done, for every screen that says so. Null while nobody can know. */
import { orderLinks } from '../domain/requests/orderMatch'
import { type Job, type Work, jobsIn, orderWork } from '../domain/requests/orderWork'
import type { RequestRecord } from '../domain/requests/types'
import type { DocumentRecord } from '../data/repositories'
import { useAppData } from './store'

export interface Jobs {
  readonly jobs: readonly Job<DocumentRecord>[] | null
  /** By the order. */
  readonly work: ReadonlyMap<string, Work<DocumentRecord>> | null
}
const UNKNOWN: Jobs = { jobs: null, work: null }

/** The last answer: the menu, the screen and every row of a list ask for the same one. */
let last: { readonly of: readonly unknown[]; readonly found: Jobs } | undefined
export function jobsOf(orders: readonly RequestRecord[], requests: readonly RequestRecord[], documents: readonly DocumentRecord[]): Jobs {
  if (last?.of[0] === orders && last.of[1] === requests && last.of[2] === documents) return last.found
  const links = orderLinks(orders, requests, documents)
  const work = orderWork(orders, requests, documents, links)
  const found = { jobs: jobsIn(requests, documents, work, links), work }
  last = { of: [orders, requests, documents], found }
  return found
}

export function useJobs(): Jobs {
  const { orders, requests, documents, loading, missing } = useAppData()
  // A list that could not be read is empty because nobody knows: nothing is asked for from one.
  return loading || missing.includes('requests') || missing.includes('documents') ? UNKNOWN : jobsOf(orders, requests, documents)
}
