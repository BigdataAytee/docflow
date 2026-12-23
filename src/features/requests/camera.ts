/**
 * THE PHOTO THAT NEVER CAME BACK.
 *
 * A phone short of memory closes the browser while its camera is open. The app
 * then starts again from nothing, the photo is not in it, and nothing said so:
 * it looked exactly like an app that had hung. So the camera being opened is
 * written down, and an app that starts with that still written says what
 * happened.
 */
const KEY = 'docflow.camera'
/** Older than this it is a tab somebody came back to, not a photo they await. */
const RECENT_MS = 30 * 60_000

/** Storage is refused in a private frame: then there is nothing to say. */
const quietly = <T,>(work: () => T): T | null => {
  try {
    return work()
  } catch {
    return null
  }
}

const back = (): void => {
  if (document.visibilityState === 'visible') cameraDone()
}

export function cameraOpened(): void {
  quietly(() => sessionStorage.setItem(KEY, String(Date.now())))
  // Still here when it closes: whatever happens next, this app saw it.
  document.addEventListener('visibilitychange', back)
}

export function cameraDone(): void {
  document.removeEventListener('visibilitychange', back)
  quietly(() => sessionStorage.removeItem(KEY))
}

/** Once, as the app starts: whether the camera took it down with it. */
export function photoLost(): boolean {
  const opened = Number(quietly(() => sessionStorage.getItem(KEY)) ?? 0)
  cameraDone()
  return opened > 0 && Date.now() - opened < RECENT_MS
}
