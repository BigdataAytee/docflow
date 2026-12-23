/**
 * What happens when somebody taps "Back up all my records".
 *
 * IT SAVES A FILE, and says "Exported" only when one was made. This went
 * through the share sheet, and where that could not carry a file (every
 * computer, and Chrome on Android for a `.json`) the records went to the
 * clipboard while the screen named a file that did not exist. This is the
 * owner's only backup (Rule #6), so it is a download, which works offline.
 */

import type { SaveFile } from '../../share/save'
import type { Repositories } from '../../data/repositories/types'
import { noteBackup } from './lastBackup'
import { type ExportResult, archiveFilename, archiveJson, exportArchive } from './archive'

export type ExportOutcome =
  | { readonly kind: 'saved'; readonly result: ExportResult; readonly filename: string }
  | { readonly kind: 'incomplete'; readonly result: ExportResult }
  | { readonly kind: 'unavailable'; readonly result: ExportResult }
  | { readonly kind: 'failed'; readonly result: ExportResult; readonly reason: string }

const encoder = new TextEncoder()

export async function runExport(
  repositories: Repositories,
  companyId: string,
  save: SaveFile,
  now?: () => Date,
): Promise<ExportOutcome> {
  const result = await exportArchive(repositories, companyId, now)

  // An incomplete archive is never handed over. The owner would keep it,
  // believe it whole, and find out when it is the only copy left.
  if (!result.complete) return { kind: 'incomplete', result }

  const filename = archiveFilename(result.archive)
  try {
    const saved = save({
      name: filename,
      mimeType: 'application/json',
      bytes: encoder.encode(archiveJson(result.archive)),
    })
    if (saved) noteBackup()
    return saved ? { kind: 'saved', result, filename } : { kind: 'unavailable', result }
  } catch (cause) {
    return { kind: 'failed', result, reason: cause instanceof Error ? cause.message : String(cause) }
  }
}
