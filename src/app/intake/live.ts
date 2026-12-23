/**
 * WHAT IS TRUE OF A PAGE ONLY WHILE THE APP IS OPEN: how much of it has been
 * read, and the file it was dropped as, which can be looked at before any copy
 * of it has been made.
 *
 * Outside React's state on purpose. Progress moves many times a second, and
 * one bar should redraw for it, not the screen the bar is on.
 */

import { useSyncExternalStore } from 'react'

const progress = new Map<string, number>()
const watching = new Set<() => void>()
const tell = (): void => watching.forEach((one) => one())

const watch = (one: () => void): (() => void) => {
  watching.add(one)
  return () => watching.delete(one)
}

/** Here, and being opened: said from the moment the file lands. */
export const LANDED = 0.02

/** Undefined once it is over. Until then it only ever goes forward. */
export function setProgress(pageId: string, fraction: number | undefined): void {
  if (fraction === undefined) progress.delete(pageId)
  else if ((progress.get(pageId) ?? 0) > fraction) return
  // To the whole hundredth: finer than that is a redraw nobody can see.
  else if (progress.get(pageId) === Math.floor(fraction * 100) / 100) return
  else progress.set(pageId, Math.floor(fraction * 100) / 100)
  tell()
}

/** Files on their way in, with no request of their own to say so on yet. */
let arriving = 0
export function setArriving(change: number): void {
  arriving += change
  tell()
}
export const useArriving = (): number => useSyncExternalStore(watch, () => arriving)

/** From 0 to 1 while a page is being read; undefined before and after. */
export const useProgress = (pageId: string): number | undefined =>
  useSyncExternalStore(watch, () => progress.get(pageId))

/** Enough for everything just dropped; the browser reads each only when shown. */
const MOST = 40
const pictures = new Map<string, string>()

export function showFile(pageId: string, file: Blob): void {
  if (typeof URL.createObjectURL !== 'function') return
  pictures.set(pageId, URL.createObjectURL(file))
  for (const oldest of pictures.keys()) {
    if (pictures.size <= MOST) break
    dropFile(oldest)
  }
}

export function dropFile(pageId: string): void {
  const url = pictures.get(pageId)
  if (url === undefined) return
  pictures.delete(pageId)
  URL.revokeObjectURL(url)
}

export const fileShown = (pageId: string): string | undefined => pictures.get(pageId)
