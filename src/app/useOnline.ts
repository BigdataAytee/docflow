import { useSyncExternalStore } from 'react'

const watch = (tell: () => void): (() => void) => {
  for (const event of ['online', 'offline']) window.addEventListener(event, tell)
  return () => {
    for (const event of ['online', 'offline']) window.removeEventListener(event, tell)
  }
}

/** Whether this browser has a connection at all, kept up to date while it is shown. */
export const useOnline = (): boolean => useSyncExternalStore(watch, () => navigator.onLine !== false)
