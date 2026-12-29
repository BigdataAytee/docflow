/** Files with no stored copy yet, and papers still being made. Kept apart so that asking costs Home nothing. */
export const unsaved = new Set<string>()
export const nothingUnsaved = (): boolean => unsaved.size === 0

/** Until it is done it is nowhere else, so closing the app is asked about. */
const stay = (event: BeforeUnloadEvent): void => event.preventDefault()
export function holdOpen(id: string, hold: boolean): void {
  if (hold) unsaved.add(id)
  else unsaved.delete(id)
  // Only while there is a reason: a page with this set is slower to come back to.
  if (unsaved.size > 0) window.addEventListener('beforeunload', stay)
  else window.removeEventListener('beforeunload', stay)
}
