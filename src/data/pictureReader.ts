/**
 * WHAT A PICTURE ASKS FOR, read online: as the app sees it. Which server is the
 * business of `src/data/supabase`; there is one only where there is an account.
 *
 * Only what the page says. A detail it does not have, or that could not be
 * read, is not here, and nothing stands in for it.
 */
import type { Contact } from '../features/contacts/contact'

export interface SeenLine {
  readonly itemNumber?: string
  readonly description: string
  /** What it is, in a few of the page's own words. */
  readonly name?: string
  readonly quantity?: number
  readonly unit?: string
  readonly unitPrice?: string
  readonly amount?: string
}
export interface SeenOnPicture {
  readonly buyer?: string
  readonly reference?: string
  /** As the page writes it: which half is the month is settled later, or not at all. */
  readonly deadline?: string
  readonly deliveryLocation?: string
  readonly address?: string
  /** The rows of sums under an order's table, as written. */
  readonly sums?: readonly string[]
  readonly lines: readonly SeenLine[]
  /** When the picture is somebody's details and nothing else: a card, the foot of an email. */
  readonly contact?: Contact
}

export interface ReaderStanding {
  /** Whether the owner lets this business use it. */
  readonly on: boolean
  /** Whether this person may change that. */
  readonly owner: boolean
  readonly spent: number
  readonly limit: number
}

/** `off`, `spent` and `no_account` stay true for a while; the rest are worth another try. */
export class NotReadOnline extends Error {
  constructor(readonly reason: string) {
    super(`not read online: ${reason}`)
    this.name = 'NotReadOnline'
  }
}

export interface PictureReader {
  /** Rejects with `NotReadOnline`. */
  read(dataUrl: string, signal: AbortSignal): Promise<SeenOnPicture>
  standing(): Promise<ReaderStanding>
  /** For everybody in the business. The server takes it from the owner only. */
  turn(on: boolean): Promise<ReaderStanding>
}
