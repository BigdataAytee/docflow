/**
 * SCREENSHOTS SHARED INTO DOCFLOW (the enquiry inbox, 22 Dec 2026).
 *
 * The main way an enquiry arrives on a phone: open the customer's email,
 * screenshot it, Share, DocFlow. Android delivers that to the activity, which
 * parks the bytes; this is the web side collecting them.
 *
 * COLLECTED, NOT PUSHED. The share can land while the app is cold, while it
 * is backgrounded, or while somebody is halfway through a quotation — so the
 * picture waits on the native side and the inbox asks for it when it is ready.
 * A push at a page that may not exist yet is a dropped screenshot, and a
 * dropped screenshot looks exactly like an app that ignored you.
 *
 * HANDED OVER ONCE. The native side clears its queue as it answers, so a
 * reload cannot turn one share into two records.
 */

import { registerPlugin } from '@capacitor/core'

interface SharePluginShape {
  takeShared(): Promise<{ images?: string[] }>
}

const Capture = registerPlugin<SharePluginShape>('Capture')

const isNative = (): boolean => document.documentElement.classList.contains('native')

/** Waiting here between the plugin answering and the inbox mounting. */
let queued: string[] = []

/*
 * Who to tell when something lands.
 *
 * The inbox drains on mount, which covers a share that STARTED the app. A
 * share that arrives while the inbox is already open would otherwise sit in
 * the queue forever — navigating to a route you are already on remounts
 * nothing — so arrivals are announced as well as parked.
 */
const listeners = new Set<() => void>()

/** Tell whoever is listening that the queue has something in it. */
const announce = (): void => {
  for (const listener of listeners) listener()
}

export function onShared(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Asks the phone for anything shared since last time.
 *
 * Returns how many arrived, so a caller can decide to go to the inbox. Off a
 * phone — and on one where the plugin is older than this call — the answer is
 * none, which is the right answer rather than an error: a browser has no
 * share sheet to have been used.
 */
export async function pollShared(): Promise<number> {
  if (!isNative()) return 0
  try {
    const result = await Capture.takeShared()
    const images = (result.images ?? []).filter((image) => image.startsWith('data:image/'))
    if (images.length === 0) return 0
    queued = [...queued, ...images]
    announce()
    return images.length
  } catch {
    return 0
  }
}

/** How many pictures are waiting to become requests. */
export const sharedCount = (): number => queued.length

/**
 * ONE picture, handed over once.
 *
 * One at a time because each may ask something, and because the duplicate
 * check on the second has to see the record the first one made. The inbox
 * comes back for the next when it has finished with this one; it used to be
 * told straight away, and two copies of a screenshot shared together were
 * both read before either was saved.
 */
export function takeOneShared(): string | undefined {
  const [first, ...rest] = queued
  if (first === undefined) return undefined
  queued = rest
  return first
}

/** For tests and for the share route itself: pretend a share arrived. */
export function queueShared(dataUrl: string): void {
  queued = [...queued, dataUrl]
  announce()
}
