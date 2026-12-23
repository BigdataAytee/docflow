/**
 * When a backup was last saved from this browser.
 *
 * Kept beside the records rather than among them: a fact about this browser,
 * and a backup put back on a new phone has not been backed up from there.
 */

const KEY = 'docflow.lastBackup'

export function lastBackup(): string | null {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? null
  } catch {
    return null
  }
}

export function noteBackup(at: Date = new Date()): void {
  try {
    globalThis.localStorage?.setItem(KEY, at.toISOString())
  } catch {
    // The file is saved either way; only the date is not remembered.
  }
}
