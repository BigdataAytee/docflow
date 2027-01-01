/** The Bin and the activity record, in memory. An entry keeps what would undo it. */
import { type ActivityEntry, type BinEntry, type BinKind, type BinRepository, calledInBin, isOver } from '../bin'
import type { MutationContext } from '../types'

export interface MemoryBin {
  /** Into the Bin, before it goes. `back` puts it where it was; `gone` is for what goes with it for good. */
  keep(companyId: string, kind: BinKind, id: string, row: object, back: () => void, gone?: () => void): void
  note(companyId: string, entry: Omit<ActivityEntry, 'id' | 'at' | 'by'>): void
  readonly repository: BinRepository
}

export function memoryBin(customerName: (id: string) => string | undefined, once: (ctx: MutationContext, work: () => object) => object): MemoryBin {
  let held: (BinEntry & { readonly companyId: string; readonly back: () => void; readonly gone: () => void })[] = []
  const lines: (ActivityEntry & { readonly companyId: string })[] = []
  const note: MemoryBin['note'] = (companyId, entry) => void lines.unshift(Object.freeze({ ...entry, companyId, id: `act_${lines.length + 1}`, at: new Date().toISOString() }))
  const letGo = (which: typeof held): void => {
    held = held.filter((entry) => !which.includes(entry))
    for (const { gone } of which) gone()
  }
  const back = (companyId: string, id: string): void => {
    const entry = held.find((each) => each.id === id && each.companyId === companyId)
    if (entry === undefined) return
    entry.back()
    held = held.filter((each) => each !== entry)
    note(companyId, { action: 'restored', kind: entry.kind, recordId: id, name: entry.name, ...(entry.sort === undefined ? {} : { sort: entry.sort }) })
  }
  return {
    note,
    keep(companyId, kind, id, row, undo, gone = () => undefined) {
      const called = calledInBin(kind, row as Readonly<Record<string, unknown>>, customerName)
      if (called === null) return
      const whose = (row as { readonly customerId?: string }).customerId
      held = [
        // Whoever it was for, if they were deleted after it, comes back with it.
        { ...called, companyId, id, kind, deletedAt: new Date().toISOString(), back: () => (whose === undefined ? undefined : back(companyId, whose), undo()), gone },
        ...held.filter((each) => each.id !== id),
      ]
      note(companyId, { action: 'deleted', kind, recordId: id, ...called })
    },
    repository: {
      async list(companyId) {
        letGo(held.filter(({ deletedAt }) => isOver(deletedAt)))
        return held.filter((entry) => entry.companyId === companyId).map(({ companyId: _c, back: _b, gone: _g, ...entry }) => entry)
      },
      async restore(companyId, id, ctx) {
        once(ctx, () => (back(companyId, id), { id }))
      },
      async empty(companyId, ctx) {
        once(ctx, () => {
          const mine = held.filter((entry) => entry.companyId === companyId)
          letGo(mine)
          if (mine.length > 0) note(companyId, { action: 'emptied', kind: 'bin', name: String(mine.length) })
          return { id: companyId }
        })
      },
      async activity(companyId) {
        return lines.filter((line) => line.companyId === companyId).map(({ companyId: _c, ...line }) => line)
      },
    },
  }
}
