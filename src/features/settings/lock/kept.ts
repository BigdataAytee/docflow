/** Whether this browser is locked, kept here because a lock belongs to a device. */
import { DEFAULT_LOCK, type LockSettings } from './lock'

const KEY = 'docflow.lock'

export function lockSettings(): LockSettings {
  try {
    const keyId = globalThis.localStorage?.getItem(KEY) ?? null
    return { ...DEFAULT_LOCK, keyId: keyId === '' ? null : keyId }
  } catch {
    return DEFAULT_LOCK
  }
}

export function keepLock({ keyId }: LockSettings): void {
  try {
    if (keyId === null) globalThis.localStorage?.removeItem(KEY)
    else globalThis.localStorage?.setItem(KEY, keyId)
  } catch {
    // Private browsing: there is nothing kept there to lock either.
  }
}
