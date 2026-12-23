/**
 * Putting a file on the device: the browser's own download.
 *
 * Used where the answer has to be A FILE. The share sheet is not that: Chrome
 * refuses to share a `.json`, a computer usually has no sheet, and the
 * fallback for both was the clipboard, which is how "Export all my data" came
 * to name a file that did not exist. A download works with no connection.
 */

import type { SharedFile } from './port'

/** True when the browser took it. False when it cannot save files at all. */
export type SaveFile = (file: SharedFile) => boolean

/** Long enough for a slow phone to start reading before the bytes go. */
const RELEASE_MS = 60_000

export const saveFile: SaveFile = (file) => {
  if (typeof globalThis.document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_MS)
  return true
}
