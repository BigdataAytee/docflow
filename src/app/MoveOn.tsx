/**
 * Moves an open page on to the version that has just arrived, at a moment that
 * costs nobody anything: on Home or in the chat, being looked at, with nothing open over it,
 * nothing typed, no file still being kept and no conversation going on.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { useNewerVersion } from '../web/offline'
import { talking } from './assistant/talking'
import { nothingUnsaved } from './intake/unsaved'
import { ASSISTANT, HOME } from './paths'

const LOOK_AGAIN_MS = 2_000

/** Whoever lives in the chat was never on Home, and stayed on an old version (29 Dec 2026). */
const WHERE: readonly string[] = [HOME, ASSISTANT]

export const free = (pathname: string): boolean =>
  WHERE.includes(pathname) &&
  document.visibilityState === 'visible' &&
  document.querySelector('[role="dialog"]') === null &&
  [...document.querySelectorAll('input, textarea')].every((box) => (box as HTMLInputElement).value === '' && box !== document.activeElement) &&
  nothingUnsaved() &&
  !talking()

export function MoveOn({ reload = () => globalThis.location.reload() }: { readonly reload?: () => void }) {
  const { pathname } = useLocation()
  const newer = useNewerVersion()
  useEffect(() => {
    if (!newer || !WHERE.includes(pathname)) return
    const look = setInterval(() => {
      if (!free(pathname)) return
      clearInterval(look)
      reload()
    }, LOOK_AGAIN_MS)
    return () => clearInterval(look)
  }, [newer, pathname, reload])
  return null
}
