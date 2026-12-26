/**
 * The optional lock (§Q Phase 4, Rule #6).
 *
 * OPTIONAL, AND OFF. A shop owner hands a phone across a counter twenty times
 * a day and does not want twenty prompts.
 *
 * IT GATES THE SCREENS, not the records. It keeps out whoever picks the phone
 * up; it does not encrypt anything, and Settings does not say it does.
 *
 * NEVER A DEAD END. There is no code of DocFlow's own, because one that is
 * forgotten is the same as losing the records. The device's own lock is asked
 * for, by fingerprint, face or its PIN, and where a device can no longer ask,
 * this lock turns itself off and the app opens.
 */

export type UnlockOutcome =
  | 'unlocked'
  /** Backed out, or not recognised: a browser does not say which. Still locked. */
  | 'refused'
  /** The device cannot ask any more. The lock turns itself off. */
  | 'unavailable'

export interface LockSettings {
  /** What this browser's own key for it is called. Null is off. */
  readonly keyId: string | null
  /**
   * How long the app may be out of sight first. Nought would lock on every
   * glance at a message, which is how people turn a lock off for good.
   */
  readonly graceSeconds: number
}

export const DEFAULT_LOCK: LockSettings = { keyId: null, graceSeconds: 30 }

/** `hiddenAt` null is an app that has only just been opened, and that always locks. */
export function shouldLock({ keyId, graceSeconds }: LockSettings, hiddenAt: number | null, now: number): boolean {
  if (keyId === null) return false
  return hiddenAt === null || now - hiddenAt >= graceSeconds * 1_000
}

export interface Authenticator {
  /** Whether this device has a lock of its own that a page may ask for. */
  available(): Promise<boolean>
  /** Asks, and keeps a key to ask with again. Null when the person or the browser said no. */
  enrol(): Promise<string | null>
  /** Asks. False for a refusal, whatever the reason. */
  verify(keyId: string): Promise<boolean>
}

export interface Unlocked {
  readonly outcome: UnlockOutcome
  /** Set when the lock itself changed. */
  readonly settings?: LockSettings
}

/**
 * One try. `anew` is for a key the device has lost, which looks just like a
 * refusal: the same finger or PIN is asked for and a new key takes its place.
 */
export async function attemptUnlock(device: Authenticator, settings: LockSettings, anew = false): Promise<Unlocked> {
  if (settings.keyId === null || !(await device.available())) return { outcome: 'unavailable', settings: { ...settings, keyId: null } }
  if (!anew) return { outcome: (await device.verify(settings.keyId)) ? 'unlocked' : 'refused' }
  const keyId = await device.enrol()
  return keyId === null ? { outcome: 'refused' } : { outcome: 'unlocked', settings: { ...settings, keyId } }
}
