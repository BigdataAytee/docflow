import type { RequestRecord } from './types'

/**
 * When it was put in, to the second. The day it came is a day, and two of one
 * day were told apart by nothing (owner, 30 Dec 2026).
 */
export const cameAt = (request: Pick<RequestRecord, 'receivedAt' | 'pages'>): string => request.pages[0]?.addedAt ?? request.receivedAt

type Came = Pick<RequestRecord, 'receivedAt' | 'pages' | 'number'>
export const newestFirst = (a: Came, b: Came): number => cameAt(b).localeCompare(cameAt(a)) || b.number.localeCompare(a.number, undefined, { numeric: true })
