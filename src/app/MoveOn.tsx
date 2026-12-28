/**
 * Moves an open page on to the version that has just arrived, at a moment that
 * costs nobody anything: on Home, being looked at, with nothing open over it,
 * nothing typed, no file still being kept and no conversation going on.
 */
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { useNewerVersion } from '../web/offline'
import { talking } from './assistant/talking'
import { nothingUnsaved } from './intake/unsaved'
import { HOME } from './paths'

const LOOK_AGAIN_MS = 2_000

export const free = (pathname: string): boolean =>
  pathname === HOME &&
  document.visibilityState === 'visible' &&
  document.querySelector('[role="dialog"]') === null &&
  [...document.querySelectorAll('input, textarea')].every((box) => (box as HTMLInputElement).value === '' && box !== document.activeElement) &&
  nothingUnsaved() &&
  !talking()

export function MoveOn({ reload = () => globalThis.location.reload() }: { readonly reload?: () => void }) {
  const { pathname } = useLocation()
  const newer = useNewerVersion()
  useEffect(() => {
    if (!newer || pathname !== HOME) return
    const look = setInterval(() => {
      if (!free(pathname)) return
      clearInterval(look)
      reload()
    }, LOOK_AGAIN_MS)
    return () => clearInterval(look)
  }, [newer, pathname, reload])
  return null
}
