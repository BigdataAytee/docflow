/** Files with no stored copy yet. Kept apart so that asking costs Home nothing. */
export const unsaved = new Set<string>()
export const nothingUnsaved = (): boolean => unsaved.size === 0
