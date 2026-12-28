/**
 * WHAT AN ENQUIRY'S PICTURE ASKS FOR (the owner's decision, 27 Dec 2026).
 *
 * The picture is sent to one of Cloudflare's own models, which reads print and
 * handwriting and names what it found. It is only offered: a person agrees to
 * it before any of it is on the record. The searchable words are something
 * else, and are always read on this device (`ocr.ts`).
 *
 * Only an enquiry's pictures, and what is given to the assistant. "Photograph
 * a document" promises the picture never leaves the device, and keeps that.
 */
import { NotReadOnline, type PictureReader, type SeenOnPicture } from '../../data/pictureReader'
import { asBlob, openPicture } from '../../web/draw'
import { TookTooLong, inTime } from '../../web/inTime'
import type { Size } from '../../web/paint'
import { dataUrlOf } from '../photos/resize'

const KEY = 'docflow.readOnline'

export function readsOnline(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setReadsOnline(on: boolean): void {
  refused = null
  try {
    if (on) globalThis.localStorage?.removeItem(KEY)
    else globalThis.localStorage?.setItem(KEY, 'off')
  } catch {
    // Kept for this visit only.
    if (!on) refused = { why: 'off', until: Infinity }
  }
}

let reader: PictureReader | null = null
/** Not asked again before this: every photo would wait to be told the same. */
let refused: { readonly why: string; readonly until: number } | null = null
/** By the page. The same one is asked about by a request and by the assistant, and costs once. */
const seen = new Map<string, Promise<SeenOnPicture>>()
const REMEMBERED = 40

export function connectReader(online: PictureReader | null): void {
  if (reader === online) return
  reader = online
  refused = null
  seen.clear()
}
/** The owner has just answered for everybody: no waiting out what was refused before. */
export const businessReads = (on: boolean): void => {
  refused = on ? null : { why: 'off', until: Date.now() + NOT_SOON_MS }
}
export const onlineReader = (): PictureReader | null => reader

/** Who hears what a reading cost, to show what is left of the day. */
let spentNow: (spent: number, limit: number) => void = () => undefined
export const whenSpent = (tell: typeof spentNow): void => void (spentNow = tell)

/** A page of sixty rows takes the best part of this to write down. */
export const ONLINE_MS = 60_000
const NOT_SOON_MS = 10 * 60_000

/** Why it would not be asked now, or null when it would. */
export function notNow(): string | null {
  if (reader === null) return 'no_account'
  if (!readsOnline()) return 'switched_off'
  if (refused !== null && Date.now() < refused.until) return refused.why
  return globalThis.navigator?.onLine === false ? 'unreachable' : null
}

/**
 * What is sent: a million and a half points, which is plenty for letters and a
 * couple of hundred kilobytes on somebody's data. Never narrower than a phone's
 * screen, or a long screenshot becomes a ribbon.
 */
export function sendingSize({ width, height }: Size): Size {
  const scale = Math.min(1, Math.max(Math.sqrt(1_500_000 / (width * height)), 900 / Math.min(width, height)))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

async function toSend(picture: Blob): Promise<string> {
  const opened = await openPicture(picture)
  try {
    const [made] = await opened.make({ from: opened.size, to: sendingSize(opened.size), type: 'image/jpeg', quality: 0.8 })
    if (made === undefined) throw new Error('no canvas')
    return await dataUrlOf(asBlob(made))
  } finally {
    opened.close()
  }
}

async function ask(online: PictureReader, picture: Blob): Promise<SeenOnPicture> {
  const stop = new AbortController()
  try {
    const { spent, limit, ...page } = await inTime(toSend(picture).then((sent) => online.read(sent, stop.signal)), ONLINE_MS)
    spentNow(spent, limit)
    return page
  } catch (cause) {
    const why = cause instanceof NotReadOnline ? cause.reason : cause instanceof TookTooLong ? 'unreachable' : 'failed'
    // One page it could not manage says nothing about the next.
    if (['off', 'spent', 'no_account'].includes(why)) refused = { why, until: Date.now() + NOT_SOON_MS }
    console.warn('A picture was not read online:', cause)
    throw cause instanceof NotReadOnline ? cause : new NotReadOnline(why)
  } finally {
    // Given up on is let go of: it is somebody's data allowance.
    stop.abort()
  }
}

/** What the picture asks for. Fails with `NotReadOnline`, saying why. `key` is the page it is. */
export function seenOn(picture: Blob, key?: string, again = false): Promise<SeenOnPicture> {
  if (again) refused = null
  const held = key === undefined ? undefined : seen.get(key)
  if (held !== undefined) return held
  const why = notNow()
  if (reader === null || why !== null) return Promise.reject(new NotReadOnline(why ?? 'no_account'))
  const asked = ask(reader, picture)
  if (key !== undefined) {
    seen.set(key, asked)
    asked.catch(() => seen.delete(key))
    if (seen.size > REMEMBERED) seen.delete([...seen.keys()][0] ?? '')
  }
  return asked
}
